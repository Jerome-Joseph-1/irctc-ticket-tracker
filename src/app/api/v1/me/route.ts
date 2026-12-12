import { auth } from "@/lib/auth";
import { problem } from "@/lib/api/http";

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return problem(401, "Sign in required");
  const { id, email, name, image } = session.user;
  return Response.json({ id, email, name, image: image ?? null });
}
