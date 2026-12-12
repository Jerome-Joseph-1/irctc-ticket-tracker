import { createHash } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { Booking } from "@/lib/api/schemas";
import { deleteDocumentIfUnused, findActive, toBooking } from "@/lib/bookings";
import { db } from "@/lib/db";
import { bookings } from "@/lib/db/schema";
import { UPLOAD_SECONDS, deleteObject, documentKey, presignUpload, readObject } from "@/lib/storage";

export type UploadResult =
  | { outcome: "stored" }
  | { outcome: "duplicate"; existingBookingId: string }
  | { outcome: "upload"; url: string; expiresAt: string }
  | { outcome: "not-found" | "replace-needs-version" };

export async function startUpload(userId: string, bookingId: string, sha256: string, sizeBytes: number, ifMatch?: number) {
  const row = await findActive(userId, bookingId);
  if (!row) return { outcome: "not-found" } satisfies UploadResult;
  if (row.documentSha256 === sha256) return { outcome: "stored" } satisfies UploadResult;

  const other = await db.query.bookings.findFirst({
    where: and(eq(bookings.userId, userId), eq(bookings.documentSha256, sha256), isNull(bookings.deletedAt), ne(bookings.id, bookingId)),
  });
  if (other) return { outcome: "duplicate", existingBookingId: other.id } satisfies UploadResult;
  if (row.documentSha256 && ifMatch !== row.version) return { outcome: "replace-needs-version" } satisfies UploadResult;

  return {
    outcome: "upload",
    url: await presignUpload(documentKey(userId, sha256), sizeBytes),
    expiresAt: new Date(Date.now() + UPLOAD_SECONDS * 1000).toISOString(),
  } satisfies UploadResult;
}

export type CompleteResult =
  | { outcome: "attached"; booking: Booking }
  | { outcome: "not-found" | "missing" | "not-pdf" | "mismatch" | "duplicate" };

/** Checks the uploaded object byte for byte, then attaches it. Safe to call again. */
export async function completeUpload(userId: string, bookingId: string, sha256: string): Promise<CompleteResult> {
  const row = await findActive(userId, bookingId);
  if (!row) return { outcome: "not-found" };
  if (row.documentSha256 === sha256) return { outcome: "attached", booking: toBooking(row) };

  const key = documentKey(userId, sha256);
  const bytes = await readObject(key);
  if (!bytes) return { outcome: "missing" };
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
    await deleteObject(key);
    return { outcome: "mismatch" };
  }
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    await deleteObject(key);
    return { outcome: "not-pdf" };
  }

  try {
    const [updated] = await db
      .update(bookings)
      .set({
        documentSha256: sha256,
        documentSize: bytes.length,
        documentUploadedAt: new Date(),
        version: sql`${bookings.version} + 1`,
        changeSeq: sql`nextval('booking_change_seq')`,
        updatedAt: new Date(),
      })
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId), isNull(bookings.deletedAt)))
      .returning();
    if (!updated) return { outcome: "not-found" };
    if (row.documentSha256) await deleteDocumentIfUnused(userId, row.documentSha256);
    return { outcome: "attached", booking: toBooking(updated) };
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") return { outcome: "duplicate" };
    throw error;
  }
}

export type RemoveResult = { outcome: "removed"; booking: Booking } | { outcome: "not-found" } | { outcome: "conflict"; booking: Booking };

/** Removes the PDF and keeps the booking. Idempotent. */
export async function removeDocument(userId: string, bookingId: string, ifMatch?: number): Promise<RemoveResult> {
  const row = await findActive(userId, bookingId);
  if (!row) return { outcome: "not-found" };
  if (!row.documentSha256) return { outcome: "removed", booking: toBooking(row) };
  if (ifMatch !== undefined && ifMatch !== row.version) return { outcome: "conflict", booking: toBooking(row) };
  const [updated] = await db
    .update(bookings)
    .set({
      documentSha256: null,
      documentSize: null,
      documentUploadedAt: null,
      version: row.version + 1,
      changeSeq: sql`nextval('booking_change_seq')`,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId))
    .returning();
  await deleteDocumentIfUnused(userId, row.documentSha256);
  return { outcome: "removed", booking: toBooking(updated) };
}
