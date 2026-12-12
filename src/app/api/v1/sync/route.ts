import { z } from "zod";
import { withUser } from "@/lib/api/http";
import { syncPage } from "@/lib/bookings";

const query = z.object({
  cursor: z.string().regex(/^\d{1,18}$/).default("0"),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const GET = withUser(async (req, userId) => {
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await syncPage(userId, Number(q.cursor), q.limit), { headers: { "cache-control": "no-store" } });
});
