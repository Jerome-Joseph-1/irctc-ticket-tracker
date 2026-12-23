import type { Booking } from "@/lib/api/schemas";
import { todayInIndia } from "@/lib/dates";
import { api, ifMatch } from "./api";
import { applyPatch, db, getMeta, type LocalBooking, type Op, setMeta, sha256 } from "./db";

/** "synced" turns back to "idle" after 1.5 s, which hides the status pill. */
export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "signed-out" | "error";

let status: SyncStatus = "idle";
/** Tickets the last sync brought from other devices, for "Synced · 1 new ticket". */
let arrived = 0;
const listeners = new Set<() => void>();

function setStatus(next: SyncStatus) {
  status = next;
  listeners.forEach((listener) => listener());
}

/** For `useSyncExternalStore`. */
export const syncStatus = {
  get: () => status,
  arrived: () => arrived,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

class SignedOut extends Error {}
class ServerError extends Error {}

/** Stops the run on answers a retry can fix later. */
function check(response: Response) {
  if (response.status === 401) throw new SignedOut();
  if (response.status >= 500 || response.status === 429) throw new ServerError(String(response.status));
}

let running: Promise<void> | null = null;
let again = false;

/** Runs one sync, or one more after the current run when called during it. */
export function requestSync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await run();
    } while (again);
  })().finally(() => (running = null));
  return running;
}

async function run() {
  if (!navigator.onLine) return setStatus("offline");
  setStatus("syncing");
  arrived = 0;
  try {
    await push();
    await pull();
    await downloadFiles();
    await purgeFiles();
    const wanted = await wantedServices();
    await syncSchedules(wanted);
    for (const [kind, numbers] of wanted) await saveRoutes(kind, [...numbers]);
    await setMeta("lastSyncedAt", new Date().toISOString());
    setStatus("synced");
    setTimeout(() => status === "synced" && setStatus("idle"), 1500);
  } catch (error) {
    if (error instanceof SignedOut) setStatus("signed-out");
    else if (error instanceof ServerError) setStatus("error");
    else if (error instanceof TypeError) setStatus("offline");
    else throw error;
  }
}

/** Sync on app start, when the app is back in front and when the network returns. No timers. */
export function startSyncTriggers() {
  const onVisible = () => document.visibilityState === "visible" && requestSync();
  const onOnline = () => requestSync();
  const onOffline = () => setStatus("offline");
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisible);
  requestSync();
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** The server's copy with this device's unsent changes on top. */
async function rebase(server: Booking) {
  let local: LocalBooking & { status?: Booking["status"] } = { ...server };
  delete local.status; // worked out on the device from today's date
  for (const op of await db.outbox.where("bookingId").equals(server.id).sortBy("seq")) {
    if (op.type === "delete") return db.bookings.delete(server.id);
    if (op.type === "put") local = applyPatch(local, op.patch);
    if (op.type === "remove-document") local.document = null;
    if (op.type === "upload") {
      const file = await db.files.get(op.sha256);
      if (file) local.document = { sha256: file.sha256, sizeBytes: file.blob.size, uploadedAt: new Date().toISOString() };
    }
  }
  await db.bookings.put(local);
}

/** Forgets a booking on this device, with its queued writes and files. */
export async function forget(bookingId: string) {
  await db.transaction("rw", db.bookings, db.outbox, db.files, async () => {
    await db.bookings.delete(bookingId);
    await db.outbox.where("bookingId").equals(bookingId).delete();
    await db.files.where("bookingId").equals(bookingId).delete();
  });
}

/** Removes a sent write, unless it was merged with a newer change while in flight, then rebases. */
async function finish(op: Op, booking?: Booking) {
  await db.transaction("rw", db.bookings, db.outbox, db.files, async () => {
    if (JSON.stringify(await db.outbox.get(op.seq!)) === JSON.stringify(op)) await db.outbox.delete(op.seq!);
    if (booking) await rebase(booking);
  });
}

/** Reloads one booking from the server after a write it refused. */
async function refresh(op: Op) {
  const { data, response } = await api.GET("/bookings/{bookingId}", { params: { path: { bookingId: op.bookingId } } });
  check(response);
  if (data) await finish(op, data);
  else {
    await finish(op);
    await forget(op.bookingId);
  }
}

async function push() {
  for (let op = await db.outbox.orderBy("seq").first(); op; op = await db.outbox.orderBy("seq").first()) {
    if (op.type === "put") await sendPut(op);
    else if (op.type === "delete") await sendDelete(op);
    else if (op.type === "upload") await sendUpload(op);
    else await sendRemoveDocument(op);
  }
}

async function sendPut(op: Op & { type: "put" }) {
  const path = { bookingId: op.bookingId };
  let version = (await db.bookings.get(op.bookingId))?.version;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error, response } = await api.PUT("/bookings/{bookingId}", {
      params: { path, header: ifMatch(version) },
      body: { kind: op.kind, ...op.patch },
    });
    check(response);
    if (data) return finish(op, data);
    if (response.status === 412 && error && "version" in error) version = error.version;
    else if (response.status === 428) {
      const current = await api.GET("/bookings/{bookingId}", { params: { path } });
      check(current.response);
      version = current.data?.version;
    } else if (response.status === 404) {
      await finish(op);
      return forget(op.bookingId);
    } else break;
  }
  await refresh(op);
}

async function sendDelete(op: Op) {
  const { response } = await api.DELETE("/bookings/{bookingId}", { params: { path: { bookingId: op.bookingId } } });
  check(response);
  await finish(op);
}

async function sendRemoveDocument(op: Op) {
  const { data, response } = await api.DELETE("/bookings/{bookingId}/document", {
    params: { path: { bookingId: op.bookingId } },
  });
  check(response);
  if (data) await finish(op, data);
  else await refresh(op);
}

async function sendUpload(op: Op & { type: "upload" }) {
  const file = await db.files.get(op.sha256);
  if (!file) return finish(op);
  const path = { bookingId: op.bookingId };
  const version = (await db.bookings.get(op.bookingId))?.version;
  const start = await api.POST("/bookings/{bookingId}/document/upload-url", {
    params: { path, header: ifMatch(version) },
    body: { sha256: file.sha256, sizeBytes: file.blob.size },
  });
  check(start.response);
  if (start.data?.result !== "upload" || !start.data.url) return refresh(op);

  const put = await fetch(start.data.url, { method: "PUT", headers: start.data.headers, body: file.blob });
  if (!put.ok) throw new ServerError(String(put.status));
  const done = await api.POST("/bookings/{bookingId}/document/complete", { params: { path }, body: { sha256: file.sha256 } });
  check(done.response);
  if (done.data) await finish(op, done.data);
  else await refresh(op);
}

async function pull() {
  let cursor = await getMeta<string>("cursor");
  for (;;) {
    const { data, response } = await api.GET("/sync", { params: { query: { cursor, limit: 200 } } });
    check(response);
    if (!data) throw new ServerError(String(response.status));
    await db.transaction("rw", [db.bookings, db.outbox, db.files, db.meta], async () => {
      for (const booking of data.changed) {
        const known = (await db.bookings.get(booking.id)) || (await db.outbox.where("bookingId").equals(booking.id).count());
        if (!known) arrived++;
        await rebase(booking);
      }
      for (const id of data.deleted) await forget(id);
      await setMeta("cursor", data.nextCursor);
    });
    cursor = data.nextCursor;
    if (!data.hasMore) return;
  }
}

/** True while the booking's PDF should be on this device. */
const keepOnDevice = (booking: LocalBooking, today: string) => !booking.localPurgeOn || booking.localPurgeOn >= today;

/** Downloads PDFs this device should hold, at most once each. */
async function downloadFiles() {
  const today = todayInIndia();
  for (const booking of await db.bookings.toArray()) {
    const wanted = booking.document?.sha256;
    if (!wanted || !keepOnDevice(booking, today) || (await db.files.get(wanted))) continue;
    const { data, response } = await api.GET("/bookings/{bookingId}/document", { params: { path: { bookingId: booking.id } } });
    check(response);
    if (!data) continue;
    const download = await fetch(data.url);
    if (!download.ok) continue;
    const blob = await download.blob();
    if ((await sha256(blob)) === wanted) await db.files.put({ sha256: wanted, bookingId: booking.id, blob });
  }
}

/** Deletes PDFs past their device window, or no longer attached, unless still waiting to upload. */
export async function purgeFiles() {
  const today = todayInIndia();
  await db.transaction("rw", db.bookings, db.outbox, db.files, async () => {
    const uploading = new Set((await db.outbox.toArray()).flatMap((op) => (op.type === "upload" ? [op.sha256] : [])));
    for (const file of await db.files.toArray()) {
      const booking = await db.bookings.get(file.bookingId);
      const attached = booking?.document?.sha256 === file.sha256 && keepOnDevice(booking, today);
      if (!attached && !uploading.has(file.sha256)) await db.files.delete(file.sha256);
    }
  });
}

/** Settings: drop downloaded PDFs and fetch them again. */
export async function downloadAgain() {
  const uploading = new Set((await db.outbox.toArray()).flatMap((op) => (op.type === "upload" ? [op.sha256] : [])));
  await db.files.filter((file) => !uploading.has(file.sha256)).delete();
  await requestSync();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Service numbers of the bookings this device holds, by kind. */
async function wantedServices() {
  const today = todayInIndia();
  const wanted = new Map<string, Set<string>>();
  for (const b of await db.bookings.toArray()) {
    if (b.serviceNumber && keepOnDevice(b, today)) wanted.set(b.kind, (wanted.get(b.kind) ?? new Set()).add(b.serviceNumber));
  }
  return wanted;
}

/** Downloads the routes this device lacks and those a month old. Routes are never dropped. */
export async function saveRoutes(kind: string, serviceNumbers: string[]) {
  const stored = await db.routes.bulkGet(serviceNumbers.map((n): [string, string] => [kind, n]));
  const due = serviceNumbers.filter((_, i) => !stored[i] || Date.now() - Date.parse(stored[i].fetchedAt) > 30 * DAY_MS);
  for (let i = 0; i < due.length; i += 50) {
    const { data, response } = await api.POST("/routes/lookup", { body: { kind, serviceNumbers: due.slice(i, i + 50) } });
    check(response);
    if (data) await db.routes.bulkPut(data.routes);
  }
}

/**
 * Timetables of the services on this device's bookings. One lookup a day sends the etags it has;
 * a service it lacks is asked for at the next sync. Timetables no booking needs are dropped.
 */
async function syncSchedules(wanted: Map<string, Set<string>>) {
  const stored = await db.schedules.toArray();
  await db.schedules.bulkDelete(stored.filter((s) => !wanted.get(s.kind)?.has(s.serviceNumber)).map((s) => [s.kind, s.serviceNumber]));

  const due = Date.now() - ((await getMeta<number>("schedulesCheckedAt")) ?? 0) > DAY_MS;
  const etags = new Map(stored.map((s) => [`${s.kind}:${s.serviceNumber}`, s.etag]));
  const skipped = new Set(due ? [] : ((await getMeta<string[]>("schedulesMissing")) ?? []));
  const missing = [...skipped];
  for (const [kind, numbers] of wanted) {
    const ask = [...numbers].filter((n) => due || !(etags.has(`${kind}:${n}`) || skipped.has(`${kind}:${n}`)));
    for (let i = 0; i < ask.length; i += 50) {
      const services = ask.slice(i, i + 50).map((serviceNumber) => ({ serviceNumber, etag: etags.get(`${kind}:${serviceNumber}`) }));
      const { data, response } = await api.POST("/schedules/lookup", { body: { kind, services } });
      check(response);
      if (!data) continue;
      await db.schedules.bulkPut(data.schedules);
      missing.push(...data.missing.map((n) => `${kind}:${n}`));
    }
  }
  await setMeta("schedulesMissing", missing);
  if (due) await setMeta("schedulesCheckedAt", Date.now());
}

/** Asks for every timetable again at once, for Settings. */
export async function updateSchedules() {
  await setMeta("schedulesCheckedAt", 0);
  await requestSync();
}
