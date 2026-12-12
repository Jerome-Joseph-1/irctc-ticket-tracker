/** Patterns that may carry personal data: query parameters, quoted values, emails, PNRs and other numbers. */
const PERSONAL = [/params: [\s\S]*/g, /"[^"]*"|'[^']*'/g, /\S+@\S+/g, /\d{4,}/g];

export const scrub = (text: string) => PERSONAL.reduce((t, p) => t.replace(p, "[redacted]"), text);

/** `/api/v1/bookings/<id>/document` → `/api/v1/bookings/:param/document`. */
const routeOf = (url: string) =>
  new URL(url).pathname.replace(/\/[^/]+/g, (segment) => (/^\/(?:[a-z-]+|v\d+)$/.test(segment) ? segment : "/:param"));

/** Logs an unexpected server error with personal data removed. Vercel keeps the logs. */
export function report(error: unknown, where: Request | string) {
  const e = error instanceof Error ? error : new Error(String(error));
  const context = typeof where === "string" ? { where } : { method: where.method, route: routeOf(where.url) };
  const code = (e.cause as { code?: unknown } | undefined)?.code; // e.g. a Postgres SQLSTATE
  console.error(JSON.stringify({ level: "error", ...context, name: e.name, code, stack: scrub((e.stack ?? e.message).split("\n").slice(0, 6).join("\n")) }));
}
