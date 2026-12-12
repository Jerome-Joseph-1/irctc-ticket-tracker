import { retention, todayInIndia } from "@/lib/dates";
import { applyPatch, db, type Op, type Patch, sha256 } from "./db";
import { purgeFiles, requestSync } from "./sync";

/** Queues a write. A change to a booking with an unsent change merges into it. */
async function queue(op: Op) {
  const last = await db.outbox.where("bookingId").equals(op.bookingId).last();
  if (op.type === "put" && last?.type === "put") await db.outbox.update(last.seq!, { patch: applyPatch(last.patch, op.patch) } as Partial<Op>);
  else await db.outbox.add(op);
}

const write = (tables: Parameters<typeof db.transaction>[1][], work: () => Promise<void>) =>
  db.transaction("rw", tables, work).then(() => void requestSync());

/** Creates or edits a booking on this device and queues it for the server. */
export const saveBooking = (id: string, kind: string, patch: Patch) =>
  write([db.bookings, db.outbox], async () => {
    const next = applyPatch((await db.bookings.get(id)) ?? { id, kind }, patch);
    const addedOn = next.createdAt?.slice(0, 10) ?? todayInIndia();
    await db.bookings.put({ ...next, ...retention(next.travelDate, addedOn) });
    await queue({ bookingId: id, type: "put", kind, patch });
  });

export const deleteBooking = (id: string) =>
  write([db.bookings, db.outbox, db.files], async () => {
    await db.bookings.delete(id);
    await db.files.where("bookingId").equals(id).delete();
    await db.outbox.where("bookingId").equals(id).delete();
    await db.outbox.add({ bookingId: id, type: "delete" });
  });

/** The booking that already holds this PDF, if any. */
export async function findByDocument(sha: string) {
  return (await db.bookings.filter((b) => b.document?.sha256 === sha).first()) ?? null;
}

/** Keeps the PDF on this device and queues its upload. Call after `saveBooking`. */
export async function attachPdf(id: string, blob: Blob) {
  const sha = await sha256(blob);
  await write([db.bookings, db.outbox, db.files], async () => {
    await db.files.put({ sha256: sha, bookingId: id, blob });
    await db.bookings.update(id, { document: { sha256: sha, sizeBytes: blob.size, uploadedAt: new Date().toISOString() } });
    await db.outbox.where("bookingId").equals(id).filter((op) => op.type === "upload").delete();
    await queue({ bookingId: id, type: "upload", sha256: sha });
  });
  await purgeFiles();
}

/** Removes only the PDF. The trip stays. */
export const removePdf = (id: string) =>
  write([db.bookings, db.outbox, db.files], async () => {
    await db.bookings.update(id, { document: null });
    await db.files.where("bookingId").equals(id).delete();
    await db.outbox.where("bookingId").equals(id).filter((op) => op.type === "upload").delete();
    await queue({ bookingId: id, type: "remove-document" });
  });
