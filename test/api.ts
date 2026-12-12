import { createHash, randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";

/** Signs up a fresh dev user and returns the session cookie. */
export async function signIn(name = "tester") {
  const res = await auth.api.signUpEmail({
    body: { email: `${name}-${randomUUID()}@dev.local`, password: "password123", name },
    asResponse: true,
  });
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

type Options = { cookie?: string; body?: unknown; ifMatch?: string | number; query?: string };

export function request(method: string, path: string, { cookie, body, ifMatch, query = "" }: Options = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  if (ifMatch !== undefined) headers.set("if-match", typeof ifMatch === "number" ? `"${ifMatch}"` : ifMatch);
  return new Request(`http://localhost:3000/api/v1${path}${query}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const params = <P>(p: P) => ({ params: Promise.resolve(p) });

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n${text}\n%%EOF`);
