import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import * as bookingRoute from "@/app/api/v1/bookings/[bookingId]/route";
import { apiFetch } from "../../../test/api-fetch";
import { params, pdf, request, sha256, signIn } from "../../../test/api";
import { db, getMeta } from "./db";
import { attachPdf, deleteBooking, removePdf, saveBooking } from "./store";
import { requestSync, syncStatus, updateSchedules } from "./sync";

const KIND = "rail.in.irctc";
const state = { cookie: "", online: true };
globalThis.fetch = apiFetch(state);
Object.defineProperty(navigator, "onLine", { get: () => state.online, configurable: true });

/** Another device writing through the API. */
async function serverBooking(id: string) {
  const res = await bookingRoute.GET(request("GET", `/bookings/${id}`, { cookie: state.cookie }), params({ bookingId: id }));
  return res.status === 200 ? await res.json() : null;
}

async function serverPut(id: string, body: object, ifMatch?: number) {
  const res = await bookingRoute.PUT(
    request("PUT", `/bookings/${id}`, { cookie: state.cookie, body: { kind: KIND, ...body }, ifMatch }),
    params({ bookingId: id }),
  );
  return res.json();
}

const ticket = (text: string) => new Blob([pdf(text)], { type: "application/pdf" });
const blobSha = async (blob: Blob) => sha256(new Uint8Array(await blob.arrayBuffer()));

beforeEach(async () => {
  await Promise.all([db.bookings, db.outbox, db.files, db.meta, db.schedules, db.routes].map((t) => t.clear()));
  state.cookie = await signIn("sync");
  state.online = true;
});

describe("sync", () => {
  it("keeps offline writes and uploads them when the network returns", async () => {
    state.online = false;
    const id = randomUUID();
    const file = ticket("offline");
    await saveBooking(id, KIND, { travelDate: "2099-01-10", serviceNumber: "12951" });
    await saveBooking(id, KIND, { reference: "1234567890" });
    await attachPdf(id, file);
    expect(syncStatus.get()).toBe("offline");
    expect(await db.outbox.count()).toBe(2); // two edits merged into one write, then the upload
    expect((await db.bookings.get(id))?.localPurgeOn).toBe("2099-01-17");

    state.online = true;
    await requestSync();
    expect(syncStatus.get()).toBe("synced");
    expect(await db.outbox.count()).toBe(0);
    const server = await serverBooking(id);
    expect(server).toMatchObject({ serviceNumber: "12951", reference: "1234567890", document: { sha256: await blobSha(file) } });
    expect(await db.bookings.get(id)).toMatchObject({ version: server.version, document: { sha256: server.document.sha256 } });
    expect(await db.files.get(server.document.sha256)).toBeTruthy();
    expect(await getMeta("lastSyncedAt")).toBeTruthy();
  });

  it("merges an edit made on another device", async () => {
    const id = randomUUID();
    await saveBooking(id, KIND, { serviceNumber: "12951" });
    await requestSync();
    await serverPut(id, { serviceName: "Rajdhani" }, 1);

    await saveBooking(id, KIND, { travelClass: "3A" });
    await requestSync();
    expect(await serverBooking(id)).toMatchObject({ serviceNumber: "12951", serviceName: "Rajdhani", travelClass: "3A", version: 3 });
    expect(await db.bookings.get(id)).toMatchObject({ serviceName: "Rajdhani", travelClass: "3A", version: 3 });
  });

  it("pulls bookings and PDFs from other devices", async () => {
    const id = randomUUID();
    await serverPut(id, { travelDate: "2099-02-01", serviceNumber: "22691" });
    await requestSync();
    expect(await db.bookings.get(id)).toMatchObject({ serviceNumber: "22691", version: 1 });

    const file = ticket("other device");
    await attachPdf(id, file);
    await requestSync();
    // A device without the PDF downloads it once.
    await db.files.clear();
    await requestSync();
    expect(await db.files.get(await blobSha(file))).toBeTruthy();
  });

  it("deletes on both sides", async () => {
    const mine = randomUUID();
    const theirs = randomUUID();
    await saveBooking(mine, KIND, { serviceNumber: "11111" });
    await saveBooking(theirs, KIND, { serviceNumber: "22222" });
    await requestSync();

    await deleteBooking(mine);
    await bookingRoute.DELETE(request("DELETE", `/bookings/${theirs}`, { cookie: state.cookie }), params({ bookingId: theirs }));
    await requestSync();
    expect(await serverBooking(mine)).toBeNull();
    expect(await db.bookings.get(theirs)).toBeUndefined();
  });

  it("drops an edit to a booking deleted elsewhere", async () => {
    const id = randomUUID();
    await saveBooking(id, KIND, { serviceNumber: "12951" });
    await requestSync();
    await bookingRoute.DELETE(request("DELETE", `/bookings/${id}`, { cookie: state.cookie }), params({ bookingId: id }));

    await saveBooking(id, KIND, { travelClass: "SL" });
    await requestSync();
    expect(await db.bookings.get(id)).toBeUndefined();
    expect(await db.outbox.count()).toBe(0);
  });

  it("removes only the PDF", async () => {
    const id = randomUUID();
    const file = ticket("remove me");
    await saveBooking(id, KIND, { travelDate: "2099-03-01" });
    await attachPdf(id, file);
    await requestSync();
    const sha = await blobSha(file);

    await removePdf(id);
    expect(await db.files.get(sha)).toBeUndefined();
    await requestSync();
    expect(await serverBooking(id)).toMatchObject({ travelDate: "2099-03-01", document: null });
    expect(await db.bookings.get(id)).toMatchObject({ document: null });
  });

  it("uploads past tickets but keeps no PDF for them on the device", async () => {
    const id = randomUUID();
    const file = ticket("old trip");
    await saveBooking(id, KIND, { travelDate: "2020-01-01" });
    await attachPdf(id, file);
    expect(await db.files.count()).toBe(1); // kept until uploaded
    await requestSync();
    expect((await serverBooking(id)).document.sha256).toBe(await blobSha(file));
    expect(await db.files.count()).toBe(0);
  });

  it("keeps queued writes when the session has expired", async () => {
    state.cookie = "";
    await saveBooking(randomUUID(), KIND, { serviceNumber: "12951" });
    await requestSync();
    expect(syncStatus.get()).toBe("signed-out");
    expect(await db.outbox.count()).toBe(1);
  });

  it("keeps timetables for its bookings, asking the server once a day", async () => {
    const [id, other] = [randomUUID(), randomUUID()];
    await saveBooking(id, KIND, { travelDate: "2099-01-10", serviceNumber: "12951" });
    await saveBooking(other, KIND, { travelDate: "2099-01-11", serviceNumber: "99999" });
    await requestSync();
    expect((await db.schedules.toArray()).map((s) => s.serviceNumber)).toEqual(["12951"]);
    expect(await getMeta("schedulesMissing")).toEqual([`${KIND}:99999`]);

    const calls: string[] = [];
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(new Request(input, init).url);
      return inner(input, init);
    };
    await requestSync();
    expect(calls.filter((url) => url.endsWith("/schedules/lookup"))).toHaveLength(0);
    await updateSchedules();
    expect(calls.filter((url) => url.endsWith("/schedules/lookup"))).toHaveLength(1);
    globalThis.fetch = inner;

    await deleteBooking(id);
    await requestSync();
    expect(await db.schedules.count()).toBe(0);
  });

  it("downloads each route once, keeps it for good and asks again after a month", async () => {
    const calls: string[] = [];
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push((input as Request).url);
      return inner(input, init);
    };
    const asked = () => calls.filter((url) => url.endsWith("/routes/lookup")).length;
    const id = randomUUID();
    await saveBooking(id, KIND, { travelDate: "2099-01-10", serviceNumber: "12951" });
    await requestSync();
    const route = (await db.routes.get([KIND, "12951"]))!;
    expect(route.path).toBeTruthy();
    expect(asked()).toBe(1);

    await deleteBooking(id);
    await requestSync();
    expect(await db.routes.count()).toBe(1);
    await saveBooking(id, KIND, { travelDate: "2099-01-10", serviceNumber: "12951" });
    await requestSync();
    expect(asked()).toBe(1);

    await db.routes.put({ ...route, fetchedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString() });
    await requestSync();
    expect(asked()).toBe(2);
    globalThis.fetch = inner;
  });

  it("checks every timetable again after the upgrade that added coach position", async () => {
    await db.delete();
    const old = new Dexie("tickets");
    old.version(2).stores({ bookings: "id, travelDate", outbox: "++seq, bookingId", files: "sha256, bookingId", meta: "key", schedules: "[kind+serviceNumber]" });
    await old.table("meta").put({ key: "schedulesCheckedAt", value: Date.now() });
    old.close();
    await db.open();
    expect(await getMeta("schedulesCheckedAt")).toBeUndefined();
  });

  it("asks for saved routes again after the upgrade that named their stations, and keeps them until then", async () => {
    await db.delete();
    const old = new Dexie("tickets");
    old.version(4).stores({ bookings: "id, travelDate", outbox: "++seq, bookingId", files: "sha256, bookingId", meta: "key", schedules: "[kind+serviceNumber]", routes: "[kind+serviceNumber]" });
    await old.table("routes").put({ kind: KIND, serviceNumber: "12951", path: "old", places: [{ code: "MX", lat: 19, lng: 72.8 }], fetchedAt: new Date().toISOString() });
    old.close();
    await db.open();
    expect(await db.routes.get([KIND, "12951"])).toMatchObject({ path: "old" });
    await saveBooking(randomUUID(), KIND, { travelDate: "2099-01-10", serviceNumber: "12951" });
    await requestSync();
    expect((await db.routes.get([KIND, "12951"]))!.places).toContainEqual(expect.objectContaining({ code: "MX", name: "Mahalakshmi" }));
  });
});
