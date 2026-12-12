import { z } from "zod";
import { withUser } from "@/lib/api/http";
import { pushSubscription } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { scheduleReminders } from "@/lib/reminders";
import { report } from "@/lib/report";

export const PUT = withUser(async (req, userId) => {
  const { endpoint, keys, leadHours } = pushSubscription.parse(await req.json());
  const values = { userId, p256dh: keys.p256dh, auth: keys.auth, leadHours };
  await db.insert(pushSubscriptions).values({ endpoint, ...values }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
  await scheduleReminders({ userId }).catch((error) => report(error, req));
  return new Response(null, { status: 204 });
});

export const DELETE = withUser(async (req, userId) => {
  const { endpoint } = z.object({ endpoint: z.url().max(1000) }).parse(await req.json());
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
  return new Response(null, { status: 204 });
});
