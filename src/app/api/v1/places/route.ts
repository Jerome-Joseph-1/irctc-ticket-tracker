import { problem, withUser } from "@/lib/api/http";
import { findPlaces } from "@/lib/api/schemas";
import { getProvider } from "@/providers";

export const GET = withUser(async (req) => {
  const { kind, q } = findPlaces.parse(Object.fromEntries(new URL(req.url).searchParams));
  const finder = await getProvider(kind)?.finder?.();
  if (!finder) return problem(400, "This kind cannot be searched");
  return Response.json({ places: await finder.places(q) });
});
