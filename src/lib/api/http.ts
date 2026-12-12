import { z } from "zod";
import { auth } from "@/lib/auth";

export function problem(status: number, title: string, detail?: string) {
  return Response.json(
    { type: "about:blank", title, status, ...(detail && { detail }) },
    { status, headers: { "content-type": "application/problem+json" } },
  );
}

export const notFound = () => problem(404, "Not found");

/** `"7"`, `W/"7"` or `7` → 7. Anything else → undefined. */
export function parseIfMatch(req: Request): number | undefined {
  const match = req.headers.get("if-match")?.match(/^(?:W\/)?"?(\d+)"?$/);
  return match ? Number(match[1]) : undefined;
}

export const etag = (version: number) => `"${version}"`;

type Handler<P> = (req: Request, userId: string, params: P) => Promise<Response>;

/** Signs in the caller, turns validation errors into 400 and hides other errors behind a 500. */
export function withUser<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) return problem(401, "Sign in required");
    try {
      return await handler(req, session.user.id, await ctx.params);
    } catch (error) {
      if (error instanceof z.ZodError) return problem(400, "Invalid request", z.prettifyError(error));
      if (error instanceof SyntaxError) return problem(400, "Invalid JSON");
      throw error;
    }
  };
}

export const isUuid = (id: string) => z.uuid().safeParse(id).success;
