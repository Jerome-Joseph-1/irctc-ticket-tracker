import { problem } from "@/lib/api/http";
import { reminderMessage, sendReminder, verified } from "@/lib/reminders";
import { report } from "@/lib/report";

/** QStash delivers each queued reminder here. A 500 makes QStash retry. */
export async function POST(req: Request) {
  const body = await req.text();
  if (!(await verified(req, body))) return problem(401, "Invalid signature");
  try {
    return Response.json({ result: await sendReminder(reminderMessage.parse(JSON.parse(body))) });
  } catch (error) {
    report(error, req);
    return problem(500, "Reminder failed");
  }
}
