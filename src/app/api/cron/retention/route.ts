import { problem } from "@/lib/api/http";
import { runRetention } from "@/lib/bookings";
import { report } from "@/lib/report";

/** Called daily by Vercel Cron, which sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return problem(401, "Unauthorized");
  try {
    return Response.json(await runRetention());
  } catch (error) {
    report(error, req);
    return problem(500, "Retention failed");
  }
}
