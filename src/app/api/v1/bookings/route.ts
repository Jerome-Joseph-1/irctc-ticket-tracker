import { z } from "zod";
import { problem, withUser } from "@/lib/api/http";
import { listBookings } from "@/lib/bookings";

const query = z
  .object({
    status: z.enum(["upcoming", "past", "undated", "all"]).default("all"),
    kind: z.array(z.string().max(64)).max(20).optional(),
    serviceNumber: z.array(z.string().regex(/^[A-Za-z0-9-]{1,12}$/)).max(20).optional(),
    on: z.iso.date().optional(),
    after: z.iso.date().optional(),
    before: z.iso.date().optional(),
    q: z.string().min(1).max(64).optional(),
    cursor: z.string().regex(/^\d{1,9}$/).default("0"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((v) => !(v.on && (v.after || v.before)), "`on` cannot be combined with `after` or `before`");

export const GET = withUser(async (req, userId) => {
  const params = new URL(req.url).searchParams;
  const parsed = query.safeParse({
    ...Object.fromEntries(params),
    kind: params.getAll("kind").length ? params.getAll("kind") : undefined,
    serviceNumber: params.getAll("serviceNumber").length ? params.getAll("serviceNumber") : undefined,
  });
  if (!parsed.success) return problem(400, "Invalid request", z.prettifyError(parsed.error));
  const { cursor, ...filters } = parsed.data;
  return Response.json(await listBookings(userId, { ...filters, offset: Number(cursor) }));
});
