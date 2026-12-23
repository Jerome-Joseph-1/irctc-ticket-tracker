import { withUser } from "@/lib/api/http";
import { routeLookup } from "@/lib/api/schemas";
import { lookupRoutes } from "@/lib/routes";

export const POST = withUser(async (req) => Response.json({ routes: await lookupRoutes(routeLookup.parse(await req.json())) }));
