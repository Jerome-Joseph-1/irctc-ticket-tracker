import createClient from "openapi-fetch";
import type { paths } from "@/lib/api/spec";

/** The API, on the same origin on the web. Native shells set `NEXT_PUBLIC_API_URL`. */
export const api = createClient<paths>({
  baseUrl: `${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1`,
  credentials: "include",
  fetch: (request) => globalThis.fetch(request),
});

/** `If-Match` for a booking version. */
export const ifMatch = (version: number | undefined) => (version ? { "If-Match": `"${version}"` } : {});
