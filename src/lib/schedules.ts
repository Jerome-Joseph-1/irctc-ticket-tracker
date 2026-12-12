import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Schedule, ScheduleLookup, ScheduleLookupResult } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { schedules } from "@/lib/db/schema";
import { report } from "@/lib/report";
import { getProvider } from "@/providers";
import type { Timetable } from "@/providers/types";

type Row = typeof schedules.$inferSelect;

/** A stored timetable is asked for again upstream after a day. */
const FRESH_MS = 24 * 60 * 60 * 1000;

const toSchedule = (row: Row): Schedule => ({
  kind: row.kind,
  serviceNumber: row.serviceNumber,
  etag: row.etag,
  ...(row.data as Timetable),
  fetchedAt: row.fetchedAt.toISOString(),
});

async function refresh(kind: string, serviceNumber: string, fetch: (n: string) => Promise<Timetable | null>, stored?: Row) {
  try {
    const timetable = await fetch(serviceNumber);
    if (!timetable) return undefined;
    const etag = createHash("sha256").update(JSON.stringify(timetable)).digest("hex").slice(0, 16);
    const values = { etag, data: timetable, fetchedAt: new Date() };
    const [row] = await db
      .insert(schedules)
      .values({ kind, serviceNumber, ...values })
      .onConflictDoUpdate({ target: [schedules.kind, schedules.serviceNumber], set: values })
      .returning();
    return row;
  } catch (error) {
    report(error, `schedules ${kind}`);
    return stored; // an older copy beats none while the source is down
  }
}

/** Timetables shared by all users, fetched from the provider's source when missing or a day old. */
export async function lookupSchedules({ kind, services }: ScheduleLookup): Promise<ScheduleLookupResult> {
  const source = await getProvider(kind)?.schedules?.();
  const numbers = [...new Set(services.map((s) => s.serviceNumber))];
  const rows = await db
    .select()
    .from(schedules)
    .where(and(eq(schedules.kind, kind), inArray(schedules.serviceNumber, numbers)));
  const stored = new Map(rows.map((row) => [row.serviceNumber, row]));
  const found = await Promise.all(
    numbers.map((n) => {
      const row = stored.get(n);
      const fresh = row && Date.now() - row.fetchedAt.getTime() < FRESH_MS;
      return !source || fresh ? row : refresh(kind, n, source, row);
    }),
  );
  const known = new Map(services.map((s) => [s.serviceNumber, s.etag]));
  return {
    schedules: found.filter((row) => row && row.etag !== known.get(row.serviceNumber)).map((row) => toSchedule(row!)),
    missing: numbers.filter((_, i) => !found[i]),
  };
}
