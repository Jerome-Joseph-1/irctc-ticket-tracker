import Dexie, { type EntityTable, type Table } from "dexie";
import type { Booking, BookingInput, Route, Schedule } from "@/lib/api/schemas";

/** Changed fields of a booking. `null` clears a field. */
export type Patch = Omit<BookingInput, "kind">;

/** A booking on this device. `version` is absent until the server has it. */
export type LocalBooking = BookingInput &
  Partial<Pick<Booking, "version" | "document" | "localPurgeOn" | "serverDeleteOn" | "createdAt" | "updatedAt">> & {
    id: string;
  };

/** A write waiting to reach the server, sent in `seq` order. */
export type Op = { seq?: number; bookingId: string } & (
  | { type: "put"; kind: string; patch: Patch }
  | { type: "delete" }
  | { type: "upload"; sha256: string }
  | { type: "remove-document" }
);

/** A PDF kept on this device, keyed by its SHA-256. */
export interface StoredFile {
  sha256: string;
  bookingId: string;
  blob: Blob;
}

export interface Meta {
  /**
   * `schedulesCheckedAt`: last daily timetable check. `schedulesMissing`: `kind:number` the source lacked then.
   * `reminders`: the lead times in hours while this device gets reminders (one number on older versions).
   */
  key: "cursor" | "user" | "lastSyncedAt" | "schedulesCheckedAt" | "schedulesMissing" | "reminders";
  value: unknown;
}

export const db = new Dexie("tickets") as Dexie & {
  bookings: EntityTable<LocalBooking, "id">;
  outbox: EntityTable<Op, "seq">;
  files: EntityTable<StoredFile, "sha256">;
  meta: EntityTable<Meta, "key">;
  schedules: Table<Schedule, [string, string]>;
  routes: Table<Route, [string, string]>;
};

db.version(1).stores({
  bookings: "id, travelDate",
  outbox: "++seq, bookingId",
  files: "sha256, bookingId",
  meta: "key",
});

db.version(2).stores({ schedules: "[kind+serviceNumber]" });

// Timetables gained coach position: check every timetable again at the next sync.
db.version(3).stores({}).upgrade((tx) => tx.table("meta").delete("schedulesCheckedAt"));

db.version(4).stores({ routes: "[kind+serviceNumber]" });

// Routes gained the names of places: ask for every route again at the next sync.
db.version(5).stores({}).upgrade((tx) => tx.table("routes").toCollection().modify({ fetchedAt: new Date(0).toISOString() }));

export async function getMeta<T>(key: Meta["key"]) {
  return (await db.meta.get(key))?.value as T | undefined;
}

export const setMeta = (key: Meta["key"], value: unknown) => db.meta.put({ key, value });

/** Applies a patch the way the server does: top-level fields replace, `fieldSources` merges. */
export function applyPatch<T extends Patch>(target: T, patch: Patch): T {
  const fieldSources = { ...target.fieldSources, ...patch.fieldSources };
  return { ...target, ...patch, fieldSources: Object.keys(fieldSources).length ? fieldSources : undefined };
}

export async function sha256(blob: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
