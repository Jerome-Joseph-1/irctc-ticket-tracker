import { problem } from "@/lib/api/http";
import { runRetention } from "@/lib/bookings";
import { pruneReminders, scheduleReminders } from "@/lib/reminders";
import { report } from "@/lib/report";

/** Called daily by Vercel Cron, which sends `Authorization: Bearer $CRON_SECRET`: retention, then reminders. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return problem(401, "Unauthorized");
  try {
    const retention = await runRetention();
    await pruneReminders();
    return Response.json({ ...retention, reminders: await scheduleReminders() });
  } catch (error) {
    report(error, req);
    return problem(500, "Daily job failed");
  }
}
