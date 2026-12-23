import * as me from "@/app/api/v1/me/route";
import * as sync from "@/app/api/v1/sync/route";
import * as booking from "@/app/api/v1/bookings/[bookingId]/route";
import * as document from "@/app/api/v1/bookings/[bookingId]/document/route";
import * as uploadUrl from "@/app/api/v1/bookings/[bookingId]/document/upload-url/route";
import * as complete from "@/app/api/v1/bookings/[bookingId]/document/complete/route";
import * as lookup from "@/app/api/v1/schedules/lookup/route";
import * as routeLookup from "@/app/api/v1/routes/lookup/route";

type Handler = (req: Request, ctx: { params: Promise<{ bookingId: string }> }) => Promise<Response>;

const routes: [RegExp, Record<string, Handler>][] = [
  [/^\/me$/, me as unknown as Record<string, Handler>],
  [/^\/sync$/, sync as unknown as Record<string, Handler>],
  [/^\/bookings\/([^/]+)$/, booking as unknown as Record<string, Handler>],
  [/^\/bookings\/([^/]+)\/document$/, document as unknown as Record<string, Handler>],
  [/^\/bookings\/([^/]+)\/document\/upload-url$/, uploadUrl as unknown as Record<string, Handler>],
  [/^\/bookings\/([^/]+)\/document\/complete$/, complete as unknown as Record<string, Handler>],
  [/^\/schedules\/lookup$/, lookup as unknown as Record<string, Handler>],
  [/^\/routes\/lookup$/, routeLookup as unknown as Record<string, Handler>],
];

const realFetch = globalThis.fetch;

/**
 * A `fetch` that sends API calls straight to the route handlers as the given user and other
 * calls (presigned storage URLs) to the network. `online: false` fails every call like a dropped network.
 */
export function apiFetch(state: { cookie: string; online: boolean }): typeof fetch {
  return async (input, init) => {
    if (!state.online) throw new TypeError("fetch failed");
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/v1/")) return realFetch(req);
    const path = url.pathname.slice("/api/v1".length);
    for (const [pattern, module] of routes) {
      const match = pattern.exec(path);
      const handler = match && module[req.method];
      if (!handler) continue;
      const headers = new Headers(req.headers);
      headers.set("cookie", state.cookie);
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer();
      return handler(new Request(req.url, { method: req.method, headers, body }), {
        params: Promise.resolve({ bookingId: match[1] }),
      });
    }
    return new Response(null, { status: 404 });
  };
}
