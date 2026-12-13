import { problem, withUser } from "@/lib/api/http";
import { findServices } from "@/lib/api/schemas";
import { getProvider } from "@/providers";

export const GET = withUser(async (req) => {
  const query = findServices.parse(Object.fromEntries(new URL(req.url).searchParams));
  const finder = await getProvider(query.kind)?.finder?.();
  if (!finder) return problem(400, "This kind cannot be searched");
  const services = "q" in query ? await finder.services(query.q) : await finder.between(query.from, query.to);
  return Response.json({ services });
});
