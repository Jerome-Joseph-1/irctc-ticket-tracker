import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { apiLimits, bookings } from "@/lib/db/schema";
import { LIMITS } from "@/lib/rate-limit";
import * as retention from "../cron/retention/route";
import * as lookup from "./schedules/lookup/route";
import { documentKey, readObject } from "@/lib/storage";
import { params, pdf, request, sha256, signIn } from "../../../../test/api";
import * as booking from "./bookings/[bookingId]/route";
import * as complete from "./bookings/[bookingId]/document/complete/route";
import * as document from "./bookings/[bookingId]/document/route";
import * as uploadUrl from "./bookings/[bookingId]/document/upload-url/route";
import * as list from "./bookings/route";
import * as me from "./me/route";
import * as sync from "./sync/route";

const ticket = {
  kind: "rail.in.irctc",
  travelDate: "2027-01-10",
  serviceNumber: "12951",
  reference: "4521678903",
  origin: { code: "MMCT", name: "Mumbai Central" },
  destination: { code: "NDLS", name: "New Delhi" },
  departureTime: "16:35",
  travellers: [{ name: "Asha Menon", age: 34, gender: "F", currentStatus: { raw: "CNF/B4/23/LOWER", status: "CNF" } }],
  details: { quota: "GENERAL (GN)", distanceKm: 1384 },
};

let alice: string;
let bob: string;

beforeAll(async () => {
  [alice, bob] = await Promise.all([signIn("alice"), signIn("bob")]);
});

const userIdOf = async (cookie: string) => (await (await me.GET(request("GET", "/me", { cookie }))).json()).id as string;

const put = (cookie: string, id: string, body: unknown, ifMatch?: number) =>
  booking.PUT(request("PUT", `/bookings/${id}`, { cookie, body, ifMatch }), params({ bookingId: id }));
const get = (cookie: string, id: string) => booking.GET(request("GET", `/bookings/${id}`, { cookie }), params({ bookingId: id }));
const del = (cookie: string, id: string, ifMatch?: number) =>
  booking.DELETE(request("DELETE", `/bookings/${id}`, { cookie, ifMatch }), params({ bookingId: id }));
const syncAll = async (cookie: string, cursor = "0", limit = 500) =>
  (await sync.GET(request("GET", "/sync", { cookie, query: `?cursor=${cursor}&limit=${limit}` }), params({}))).json();

async function attach(cookie: string, id: string, bytes: Uint8Array<ArrayBuffer>, ifMatch?: number) {
  const hash = sha256(bytes);
  const start = await uploadUrl.POST(
    request("POST", `/bookings/${id}/document/upload-url`, { cookie, body: { sha256: hash, sizeBytes: bytes.length }, ifMatch }),
    params({ bookingId: id }),
  );
  const plan = await start.json();
  if (plan.result === "upload") {
    const uploaded = await fetch(plan.url, { method: "PUT", headers: plan.headers, body: bytes });
    expect(uploaded.ok).toBe(true);
  }
  const done = await complete.POST(
    request("POST", `/bookings/${id}/document/complete`, { cookie, body: { sha256: hash } }),
    params({ bookingId: id }),
  );
  return { start: plan, done };
}

describe("auth", () => {
  it("refuses every endpoint without a session", async () => {
    const id = randomUUID();
    const responses = await Promise.all([
      me.GET(request("GET", "/me")),
      sync.GET(request("GET", "/sync"), params({})),
      list.GET(request("GET", "/bookings"), params({})),
      put("", id, ticket),
      get("", id),
      del("", id),
      document.GET(request("GET", `/bookings/${id}/document`), params({ bookingId: id })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401, 401]);
  });

  it("returns the signed-in user", async () => {
    const body = await (await me.GET(request("GET", "/me", { cookie: alice }))).json();
    expect(body).toMatchObject({ name: "alice", email: expect.stringMatching(/@dev\.local$/) });
  });
});

describe("bookings", () => {
  it("creates with retention dates and status", async () => {
    const id = randomUUID();
    const res = await put(alice, id, ticket);
    expect(res.status).toBe(201);
    expect(res.headers.get("etag")).toBe('"1"');
    expect(await res.json()).toMatchObject({
      id,
      version: 1,
      status: "upcoming",
      localPurgeOn: "2027-01-17",
      serverDeleteOn: "2028-01-17",
      document: null,
      travellers: ticket.travellers,
    });
  });

  it("gives undated bookings 120 days on the device", async () => {
    const body = await (await put(alice, randomUUID(), { kind: "rail.in.irctc" })).json();
    expect(body.status).toBe("undated");
    const added = new Date(body.createdAt);
    const expected = new Date(Date.UTC(added.getUTCFullYear(), added.getUTCMonth(), added.getUTCDate() + 120));
    // The added date is taken in India, which can be one day after UTC.
    expect([0, 1]).toContain((Date.parse(body.localPurgeOn) - expected.getTime()) / 86_400_000);
  });

  it("treats a retried create as a no-op (T-26)", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const retry = await put(alice, id, ticket);
    expect(retry.status).toBe(200);
    expect((await retry.json()).version).toBe(1);
  });

  it("needs the current version to change a booking", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    expect((await put(alice, id, { kind: ticket.kind, serviceName: "Rajdhani" })).status).toBe(428);

    const stale = await put(alice, id, { kind: ticket.kind, serviceName: "Rajdhani" }, 7);
    expect(stale.status).toBe(412);
    expect((await stale.json()).version).toBe(1);

    const ok = await put(alice, id, { kind: ticket.kind, serviceName: "Rajdhani", reference: null }, 1);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ version: 2, serviceName: "Rajdhani", reference: null, serviceNumber: "12951" });
  });

  it("moves retention when the travel date changes", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const body = await (await put(alice, id, { kind: ticket.kind, travelDate: "2027-02-27" }, 1)).json();
    expect(body).toMatchObject({ localPurgeOn: "2027-03-06", serverDeleteOn: "2028-03-06" });
  });

  it("validates kind, details and fields", async () => {
    const id = randomUUID();
    expect((await put(alice, randomUUID(), { ...ticket, kind: "rail.xx.unknown" })).status).toBe(422);
    expect((await put(alice, randomUUID(), { ...ticket, details: { quota: 5 } })).status).toBe(422);
    expect((await put(alice, randomUUID(), { ...ticket, departureTime: "25:00" })).status).toBe(400);
    expect((await put(alice, randomUUID(), { ...ticket, travellers: Array(10).fill({ name: "x" }) })).status).toBe(400);
    await put(alice, id, ticket);
    expect((await put(alice, id, { ...ticket, kind: "flight" }, 1)).status).toBe(422);
    expect((await put(alice, "not-a-uuid", ticket)).status).toBe(404);
  });

  it("keeps each user's bookings private (T-33)", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    expect((await get(bob, id)).status).toBe(404);
    expect((await put(bob, id, { ...ticket, serviceName: "Mine now" })).status).toBe(404);
    expect((await put(bob, id, { ...ticket, serviceName: "Mine now" }, 1)).status).toBe(404);
    expect((await del(bob, id)).status).toBe(204);
    expect((await get(alice, id)).status).toBe(200);

    const bobSync = await syncAll(bob);
    expect([...bobSync.changed.map((b: { id: string }) => b.id), ...bobSync.deleted]).not.toContain(id);
    const bobList = await (await list.GET(request("GET", "/bookings", { cookie: bob }), params({}))).json();
    expect(bobList.items.map((b: { id: string }) => b.id)).not.toContain(id);
  });

  it("deletes idempotently and leaves a tombstone without personal data", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    expect((await del(alice, id, 3)).status).toBe(412);
    expect((await del(alice, id)).status).toBe(204);
    expect((await del(alice, id)).status).toBe(204);
    expect((await get(alice, id)).status).toBe(404);
    const [row] = await db.select().from(bookings).where(eq(bookings.id, id));
    expect(row).toMatchObject({ data: {}, reference: null, serviceNumber: null });
    expect(row.deletedAt).not.toBeNull();
  });

  it("answers a stale edit of a deleted booking with 404", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    await del(alice, id);
    expect((await put(alice, id, { kind: ticket.kind, serviceName: "x" }, 1)).status).toBe(404);
  });
});

describe("sync", () => {
  it("pages through changes and reports deletes", async () => {
    const carol = await signIn("carol");
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of ids) await put(carol, id, ticket);
    await del(carol, ids[1]);

    const first = await syncAll(carol, "0", 2);
    expect(first.hasMore).toBe(true);
    expect(first.changed.map((b: { id: string }) => b.id)).toEqual([ids[0], ids[2]].slice(0, first.changed.length));
    const rest = await syncAll(carol, first.nextCursor, 2);
    expect(rest.hasMore).toBe(false);
    const changed = [...first.changed, ...rest.changed].map((b: { id: string }) => b.id);
    expect(changed).toEqual([ids[0], ids[2]]);
    expect([...first.deleted, ...rest.deleted]).toEqual([ids[1]]);

    const none = await syncAll(carol, rest.nextCursor);
    expect(none).toMatchObject({ changed: [], deleted: [], nextCursor: rest.nextCursor, hasMore: false });
  });

  it("rejects a malformed cursor", async () => {
    const res = await sync.GET(request("GET", "/sync", { cookie: alice, query: "?cursor=abc" }), params({}));
    expect(res.status).toBe(400);
  });
});

describe("list filters", () => {
  it("filters by date, train and text", async () => {
    const dave = await signIn("dave");
    await put(dave, randomUUID(), ticket);
    await put(dave, randomUUID(), { ...ticket, travelDate: "2027-03-01", serviceNumber: "12627", destination: { code: "SBC", name: "Bengaluru" } });
    await put(dave, randomUUID(), { kind: "rail.in.irctc" });
    const ask = async (query: string) => {
      const res = await list.GET(request("GET", "/bookings", { cookie: dave, query }), params({}));
      return res.status === 200 ? (await res.json()).items.length : res.status;
    };
    expect(await ask("")).toBe(3);
    expect(await ask("?on=2027-01-10")).toBe(1);
    expect(await ask("?after=2027-02-01")).toBe(1);
    expect(await ask("?before=2027-02-01")).toBe(1);
    expect(await ask("?serviceNumber=12627&serviceNumber=12951")).toBe(2);
    expect(await ask("?q=bengal")).toBe(1);
    expect(await ask("?q=%25")).toBe(0);
    expect(await ask("?status=undated")).toBe(1);
    expect(await ask("?on=2027-01-10&after=2027-01-01")).toBe(400);
    expect(await ask("?limit=1")).toBe(1);
  });
});

describe("documents", () => {
  it("uploads, verifies, attaches and serves the owner only", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const bytes = pdf("ticket one");
    const { start, done } = await attach(alice, id, bytes);
    expect(start.result).toBe("upload");
    expect(done.status).toBe(200);
    expect((await done.json()).document).toMatchObject({ sha256: sha256(bytes), sizeBytes: bytes.length });

    const again = await complete.POST(
      request("POST", `/bookings/${id}/document/complete`, { cookie: alice, body: { sha256: sha256(bytes) } }),
      params({ bookingId: id }),
    );
    expect(again.status).toBe(200);

    const res = await document.GET(request("GET", `/bookings/${id}/document`, { cookie: alice }), params({ bookingId: id }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { url } = await res.json();
    expect(new Uint8Array(await (await fetch(url)).arrayBuffer())).toEqual(bytes);

    expect((await document.GET(request("GET", `/bookings/${id}/document`, { cookie: bob }), params({ bookingId: id }))).status).toBe(404);
    const bobStart = await uploadUrl.POST(
      request("POST", `/bookings/${id}/document/upload-url`, { cookie: bob, body: { sha256: sha256(bytes), sizeBytes: bytes.length } }),
      params({ bookingId: id }),
    );
    expect(bobStart.status).toBe(404);
  });

  it("skips uploads it already has", async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await put(alice, a, ticket);
    await put(alice, b, ticket);
    const bytes = pdf("ticket two");
    await attach(alice, a, bytes);
    const same = await attach(alice, a, bytes);
    expect(same.start.result).toBe("stored");
    const other = await attach(alice, b, bytes);
    expect(other.start).toEqual({ result: "duplicate", existingBookingId: a });
  });

  it("rejects files that are not what was promised", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const notPdf = new TextEncoder().encode("hello, not a pdf");
    expect((await attach(alice, id, notPdf)).done.status).toBe(415);

    const missing = await complete.POST(
      request("POST", `/bookings/${id}/document/complete`, { cookie: alice, body: { sha256: "a".repeat(64) } }),
      params({ bookingId: id }),
    );
    expect(missing.status).toBe(409);

    const big = await uploadUrl.POST(
      request("POST", `/bookings/${id}/document/upload-url`, { cookie: alice, body: { sha256: "b".repeat(64), sizeBytes: 11 * 1024 * 1024 } }),
      params({ bookingId: id }),
    );
    expect(big.status).toBe(413);
  });

  it("needs the version to replace a PDF, and removes the old one", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const first = pdf("first");
    const second = pdf("second");
    await attach(alice, id, first);
    const blocked = await uploadUrl.POST(
      request("POST", `/bookings/${id}/document/upload-url`, { cookie: alice, body: { sha256: sha256(second), sizeBytes: second.length } }),
      params({ bookingId: id }),
    );
    expect(blocked.status).toBe(412);
    const { done } = await attach(alice, id, second, 2);
    expect((await done.json()).document.sha256).toBe(sha256(second));
  });

  it("removes only the PDF and keeps the booking", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const bytes = pdf("to remove");
    await attach(alice, id, bytes);

    const removed = await document.DELETE(request("DELETE", `/bookings/${id}/document`, { cookie: alice }), params({ bookingId: id }));
    expect(removed.status).toBe(200);
    const body = await removed.json();
    expect(body).toMatchObject({ document: null, version: 3, serviceNumber: "12951" });
    expect(await readObject(documentKey(await userIdOf(alice), sha256(bytes)))).toBeNull();
    const again = await document.DELETE(request("DELETE", `/bookings/${id}/document`, { cookie: alice }), params({ bookingId: id }));
    expect(again.status).toBe(200);
  });

  it("deletes the stored PDF with its booking", async () => {
    const id = randomUUID();
    await put(alice, id, ticket);
    const bytes = pdf("goes with booking");
    await attach(alice, id, bytes);
    expect(await readObject(documentKey(await userIdOf(alice), sha256(bytes)))).not.toBeNull();
    await del(alice, id);
    expect(await readObject(documentKey(await userIdOf(alice), sha256(bytes)))).toBeNull();
  });
});

describe("retention", () => {
  const cron = (secret?: string) =>
    retention.GET(new Request("http://localhost:3000/api/cron/retention", { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));

  it("runs only with the cron secret", async () => {
    process.env.CRON_SECRET = "cron-secret";
    expect((await cron()).status).toBe(401);
    expect((await cron("wrong")).status).toBe(401);
    expect((await cron("cron-secret")).status).toBe(200);
  });

  it("deletes bookings and PDFs on their server delete date, then their tombstones", async () => {
    const [id, kept] = [randomUUID(), randomUUID()];
    await put(alice, id, ticket);
    await put(alice, kept, { ...ticket, reference: "1111111111" });
    const bytes = pdf("expires");
    await attach(alice, id, bytes);
    const { nextCursor } = await syncAll(alice);
    await db.update(bookings).set({ serverDeleteOn: "2020-01-01" }).where(eq(bookings.id, id));

    process.env.CRON_SECRET = "cron-secret";
    expect((await (await cron("cron-secret")).json()).expired).toBeGreaterThanOrEqual(1);
    expect((await get(alice, id)).status).toBe(404);
    expect((await get(alice, kept)).status).toBe(200);
    expect(await readObject(documentKey(await userIdOf(alice), sha256(bytes)))).toBeNull();
    expect((await syncAll(alice, nextCursor)).deleted).toEqual([id]);

    await db.update(bookings).set({ deletedAt: sql`now() - interval '91 days'` }).where(eq(bookings.id, id));
    await cron("cron-secret");
    expect(await db.query.bookings.findFirst({ where: eq(bookings.id, id) })).toBeUndefined();
  });
});

describe("rate limits", () => {
  it("answers 429 with Retry-After once a user's window is used up", async () => {
    const carol = await signIn("carol");
    const key = `api:${await userIdOf(carol)}`;
    await db.insert(apiLimits).values({ key, count: LIMITS.api.max, resetAt: sql`now() + interval '30 seconds'` });
    const res = await sync.GET(request("GET", "/sync", { cookie: carol }), params({}));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await syncAll(alice)).serverTime).toBeDefined();

    await db.update(apiLimits).set({ resetAt: sql`now()` }).where(eq(apiLimits.key, key));
    expect((await syncAll(carol)).serverTime).toBeDefined();
  });
});

describe("schedules", () => {
  const ask = async (cookie: string, body: unknown) =>
    lookup.POST(request("POST", "/schedules/lookup", { cookie, body }), params({}));

  it("returns new or changed timetables and lists unknown services", async () => {
    const first = await ask(alice, { kind: "rail.in.irctc", services: [{ serviceNumber: "12951" }, { serviceNumber: "99999" }] });
    expect(first.status).toBe(200);
    const { schedules, missing } = await first.json();
    expect(missing).toEqual(["99999"]);
    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({ kind: "rail.in.irctc", serviceNumber: "12951", runsOn: expect.arrayContaining(["MON"]) });
    expect(schedules[0].stops.at(0)).toMatchObject({ seq: 1, place: { code: "MMCT" }, arrival: null, dayOffset: 0 });
    expect(schedules[0].stops.at(-1)).toMatchObject({ place: { code: "NDLS" }, departure: null, dayOffset: 1 });

    const again = await (await ask(bob, { kind: "rail.in.irctc", services: [{ serviceNumber: "12951", etag: schedules[0].etag }] })).json();
    expect(again).toEqual({ schedules: [], missing: [] });
  });

  it("rejects malformed lookups", async () => {
    expect((await ask(alice, { kind: "rail.in.irctc", services: [] })).status).toBe(400);
    expect((await ask(alice, { kind: "rail.in.irctc", services: [{ serviceNumber: "12 951" }] })).status).toBe(400);
    const other = await ask(alice, { kind: "flight", services: [{ serviceNumber: "AI101" }] });
    expect(await other.json()).toEqual({ schedules: [], missing: ["AI101"] });
  });
});
