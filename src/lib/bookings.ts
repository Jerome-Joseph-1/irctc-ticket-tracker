import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, gt, gte, ilike, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { BookingInput, Booking } from "@/lib/api/schemas";
import { retention, todayInIndia } from "@/lib/dates";
import { db } from "@/lib/db";
import { apiLimits, bookings } from "@/lib/db/schema";
import { deleteObject, documentKey } from "@/lib/storage";
import { getProvider } from "@/providers";

type Row = typeof bookings.$inferSelect;
type Fields = Omit<BookingInput, "kind">;

const nextSeq = sql`nextval('booking_change_seq')`;

export function toBooking(row: Row, today = todayInIndia()): Booking {
  const data = row.data as Fields;
  return {
    ...data,
    id: row.id,
    kind: row.kind,
    version: row.version,
    status: !row.travelDate ? "undated" : row.travelDate >= today ? "upcoming" : "past",
    document: row.documentSha256
      ? { sha256: row.documentSha256, sizeBytes: row.documentSize!, uploadedAt: row.documentUploadedAt!.toISOString() }
      : null,
    localPurgeOn: row.localPurgeOn,
    serverDeleteOn: row.serverDeleteOn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Columns kept in step with the JSON fields, for queries and retention. */
function columns(fields: Fields, addedOn: string) {
  return {
    travelDate: fields.travelDate ?? null,
    serviceNumber: fields.serviceNumber ?? null,
    reference: fields.reference ?? null,
    ...retention(fields.travelDate, addedOn),
  };
}

export const findActive = (userId: string, id: string) =>
  db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.userId, userId), isNull(bookings.deletedAt)) });

export type PutResult =
  | { outcome: "created" | "updated" | "unchanged"; booking: Booking }
  | { outcome: "conflict"; booking: Booking }
  | { outcome: "precondition-required" | "not-found" | "kind-changed" }
  | { outcome: "invalid-details"; detail: string };

/** Create or update. `null` clears a field, an absent field keeps its value. */
export async function putBooking(userId: string, id: string, input: BookingInput, ifMatch?: number): Promise<PutResult> {
  const provider = getProvider(input.kind);
  if (!provider) return { outcome: "invalid-details", detail: `Unknown kind ${input.kind}` };
  const details = provider.details.safeParse(input.details ?? {});
  if (!details.success) return { outcome: "invalid-details", detail: details.error.message };

  const { kind, ...fields } = input;
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");

    if (!row || (row.deletedAt && row.userId === userId)) {
      if (row) await tx.delete(bookings).where(eq(bookings.id, id)); // a deleted id can be reused by its owner
      if (ifMatch !== undefined) return { outcome: "not-found" };
      const [created] = await tx
        .insert(bookings)
        .values({ id, userId, kind, data: fields, ...columns(fields, todayInIndia()) })
        .returning();
      return { outcome: "created", booking: toBooking(created) };
    }
    if (row.userId !== userId) return { outcome: "not-found" };
    if (row.kind !== kind) return { outcome: "kind-changed" };

    const current = row.data as Fields;
    // JSON round trip drops undefined keys, as storing in jsonb would.
    const merged: Fields = JSON.parse(
      JSON.stringify({ ...current, ...fields, fieldSources: { ...current.fieldSources, ...fields.fieldSources } }),
    );
    if (!Object.keys(merged.fieldSources ?? {}).length) delete merged.fieldSources;
    if (isDeepStrictEqual(merged, current)) return { outcome: "unchanged", booking: toBooking(row) };
    if (ifMatch === undefined) return { outcome: "precondition-required" };
    if (ifMatch !== row.version) return { outcome: "conflict", booking: toBooking(row) };

    const [updated] = await tx
      .update(bookings)
      .set({
        data: merged,
        ...columns(merged, row.createdAt.toISOString().slice(0, 10)),
        version: row.version + 1,
        changeSeq: nextSeq,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, id))
      .returning();
    return { outcome: "updated", booking: toBooking(updated) };
  });
}

/** Removes the stored PDF unless another of the user's bookings still uses it. */
export async function deleteDocumentIfUnused(userId: string, sha256: string) {
  const inUse = await db.query.bookings.findFirst({
    where: and(eq(bookings.userId, userId), eq(bookings.documentSha256, sha256), isNull(bookings.deletedAt)),
  });
  if (!inUse) await deleteObject(documentKey(userId, sha256));
}

/** A tombstone keeps no personal data, only the id, so other devices learn about the delete through `/sync`. */
const tombstone = () => ({
  deletedAt: new Date(),
  changeSeq: nextSeq,
  updatedAt: new Date(),
  data: {},
  serviceNumber: null,
  reference: null,
  documentSha256: null,
  documentSize: null,
  documentUploadedAt: null,
});

export type DeleteResult = { outcome: "deleted" } | { outcome: "conflict"; booking: Booking };

/** Idempotent. Keeps a tombstone. */
export async function deleteBooking(userId: string, id: string, ifMatch?: number): Promise<DeleteResult> {
  const row = await findActive(userId, id);
  if (!row) return { outcome: "deleted" };
  if (ifMatch !== undefined && ifMatch !== row.version) return { outcome: "conflict", booking: toBooking(row) };
  await db
    .update(bookings)
    .set(tombstone())
    .where(eq(bookings.id, id));
  if (row.documentSha256) await deleteDocumentIfUnused(userId, row.documentSha256);
  return { outcome: "deleted" };
}

export const TOMBSTONE_DAYS = 90;

/**
 * Daily: deletes bookings and their PDFs once `server_delete_on` has come, then removes
 * tombstones older than {@link TOMBSTONE_DAYS} days. Safe to run again.
 */
export async function runRetention(today = todayInIndia()) {
  const expired = await db
    .select({ id: bookings.id, userId: bookings.userId, documentSha256: bookings.documentSha256 })
    .from(bookings)
    .where(and(isNull(bookings.deletedAt), lte(bookings.serverDeleteOn, today)));
  if (expired.length) {
    await db
      .update(bookings)
      .set(tombstone())
      .where(inArray(bookings.id, expired.map((r) => r.id)));
  }
  for (const row of expired) if (row.documentSha256) await deleteDocumentIfUnused(row.userId, row.documentSha256);
  const purged = await db
    .delete(bookings)
    .where(lt(bookings.deletedAt, sql`now() - make_interval(days => ${TOMBSTONE_DAYS})`))
    .returning({ id: bookings.id });
  await db.delete(apiLimits).where(lt(apiLimits.resetAt, sql`now()`));
  return { expired: expired.length, purged: purged.length };
}

/** Every change after `cursor`, oldest first. */
export async function syncPage(userId: string, cursor: number, limit: number) {
  const rows = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.userId, userId), gt(bookings.changeSeq, cursor)))
    .orderBy(asc(bookings.changeSeq))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const today = todayInIndia();
  return {
    changed: page.filter((r) => !r.deletedAt).map((r) => toBooking(r, today)),
    deleted: page.filter((r) => r.deletedAt).map((r) => r.id),
    nextCursor: String(page.at(-1)?.changeSeq ?? cursor),
    hasMore: rows.length > limit,
    serverTime: new Date().toISOString(),
  };
}

export interface ListFilters {
  status: "upcoming" | "past" | "undated" | "all";
  kind?: string[];
  serviceNumber?: string[];
  on?: string;
  after?: string;
  before?: string;
  q?: string;
  offset: number;
  limit: number;
}

export async function listBookings(userId: string, f: ListFilters) {
  const today = todayInIndia();
  const like = f.q && `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.userId, userId),
        isNull(bookings.deletedAt),
        f.status === "upcoming" ? gte(bookings.travelDate, today) : undefined,
        f.status === "past" ? lt(bookings.travelDate, today) : undefined,
        f.status === "undated" ? isNull(bookings.travelDate) : undefined,
        f.kind?.length ? inArray(bookings.kind, f.kind) : undefined,
        f.serviceNumber?.length ? inArray(bookings.serviceNumber, f.serviceNumber) : undefined,
        f.on ? eq(bookings.travelDate, f.on) : undefined,
        f.after ? gte(bookings.travelDate, f.after) : undefined,
        f.before ? lte(bookings.travelDate, f.before) : undefined,
        like
          ? or(
              ilike(bookings.serviceNumber, like),
              ilike(bookings.reference, like),
              sql`${bookings.data}->'origin'->>'name' ilike ${like}`,
              sql`${bookings.data}->'origin'->>'code' ilike ${like}`,
              sql`${bookings.data}->'destination'->>'name' ilike ${like}`,
              sql`${bookings.data}->'destination'->>'code' ilike ${like}`,
            )
          : undefined,
      ),
    )
    .orderBy(sql`${bookings.travelDate} asc nulls last`, sql`${bookings.data}->>'departureTime' asc nulls last`, asc(bookings.id))
    .offset(f.offset)
    .limit(f.limit + 1);
  return {
    items: rows.slice(0, f.limit).map((r) => toBooking(r, today)),
    nextCursor: rows.length > f.limit ? String(f.offset + f.limit) : null,
  };
}
