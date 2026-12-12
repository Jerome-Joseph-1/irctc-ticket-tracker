/** Patterns that may carry personal data: query parameters, quoted values, emails, PNRs and other numbers. */
const PERSONAL = [/params: [\s\S]*/g, /"[^"]*"|'[^']*'/g, /\S+@\S+/g, /\d{4,}/g];

export const scrub = (text: string) => PERSONAL.reduce((t, p) => t.replace(p, "[redacted]"), text);

/** `/api/v1/bookings/<id>/document` → `/api/v1/bookings/:param/document`. */
const routeOf = (url: string) =>
  new URL(url).pathname.replace(/\/[^/]+/g, (segment) => (/^\/(?:[a-z-]+|v\d+)$/.test(segment) ? segment : "/:param"));

/** Logs an unexpected server error with personal data removed. Vercel keeps the logs. */
export function report(error: unknown, req: Request) {
  const e = error instanceof Error ? error : new Error(String(error));
  console.error(
    JSON.stringify({ level: "error", method: req.method, route: routeOf(req.url), name: e.name, stack: scrub(e.stack ?? e.message) }),
  );
}
