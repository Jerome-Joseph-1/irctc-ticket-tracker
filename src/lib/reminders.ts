import { Client, Receiver } from "@upstash/qstash";
import { and, between, eq, isNull, sql } from "drizzle-orm";
import { WebPushError, sendNotification } from "web-push";
import { z } from "zod";
import type { BookingInput } from "@/lib/api/schemas";
import { instantInIndia, plusDays, todayInIndia } from "@/lib/dates";
import { db } from "@/lib/db";
import { bookings, pushSubscriptions, reminders } from "@/lib/db/schema";

const HOUR = 60 * 60 * 1000;
/** Reminders are queued this far ahead. The daily job runs every 24 hours and leads go up to 48. */
const AHEAD = 78 * HOUR;

export const reminderMessage = z.strictObject({ bookingId: z.uuid(), endpoint: z.url(), sendAt: z.iso.datetime() });
export type ReminderMessage = z.infer<typeof reminderMessage>;

/** Hands a reminder to a queue that delivers it to {@link jobUrl} at `at`. */
export type Publish = (message: ReminderMessage, at: Date) => Promise<void>;
export type Send = (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, ttlSeconds: number) => Promise<void>;

export const jobUrl = () => `${process.env.BETTER_AUTH_URL}/api/jobs/reminder`;

/** QStash, when `QSTASH_TOKEN` is set. */
function qstash(): Publish | undefined {
  const token = process.env.QSTASH_TOKEN;
  if (!token) return undefined;
  const client = new Client({ token });
  return async (body, at) => {
    await client.publishJSON({ url: jobUrl(), body, notBefore: Math.ceil(at.getTime() / 1000) });
  };
}

/** Checks a QStash delivery's signature against the URL it was sent to. */
export async function verified(req: Request, body: string) {
  const receiver = new Receiver({
    currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY,
    devMode: false,
  });
  return receiver.verify({ signature: req.headers.get("upstash-signature") ?? "", body, url: jobUrl() }).catch(() => false);
}

const webPush: Send = async (subscription, payload, ttlSeconds) => {
  await sendNotification(subscription, payload, {
    TTL: ttlSeconds,
    urgency: "high",
    vapidDetails: {
      subject: process.env.BETTER_AUTH_URL!,
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      privateKey: process.env.VAPID_PRIVATE_KEY!,
    },
  });
};

type Fields = Pick<BookingInput, "serviceNumber" | "departureTime" | "origin" | "boardingAt">;

const departure = (travelDate: string | null, data: unknown) => {
  const { departureTime } = data as Fields;
  return travelDate && departureTime ? instantInIndia(travelDate, departureTime) : null;
};

/**
 * When to remind before `departs`, one time per lead. Of the times already past, only the latest
 * stays, so a trip added late gets one reminder at once and never a burst of them.
 */
export function reminderTimes(departs: Date, leadHours: number[], now = Date.now()) {
  const times = leadHours.map((h) => departs.getTime() - h * HOUR);
  const latestPast = Math.max(...times.filter((t) => t <= now));
  return times.filter((t) => t > now || t === latestPast).map((t) => new Date(t));
}

/**
 * Queues the reminders for every trip leaving within 78 hours, once per device, departure time and
 * lead time. Runs after a booking or subscription changes, and daily for everyone. Safe to run again.
 */
export async function scheduleReminders({ userId, publish = qstash() }: { userId?: string; publish?: Publish } = {}) {
  if (!publish) return 0;
  const today = todayInIndia();
  const rows = await db
    .select({ id: bookings.id, travelDate: bookings.travelDate, data: bookings.data, endpoint: pushSubscriptions.endpoint, leadHours: pushSubscriptions.leadHours })
    .from(bookings)
    .innerJoin(pushSubscriptions, eq(pushSubscriptions.userId, bookings.userId))
    .where(and(isNull(bookings.deletedAt), between(bookings.travelDate, today, plusDays(today, 4)), userId ? eq(bookings.userId, userId) : undefined));
  let queued = 0;
  for (const row of rows) {
    const departs = departure(row.travelDate, row.data);
    if (!departs || departs.getTime() <= Date.now() || departs.getTime() - Date.now() > AHEAD) continue;
    for (const sendAt of reminderTimes(departs, row.leadHours)) {
      const key = { bookingId: row.id, endpoint: row.endpoint, sendAt };
      const [added] = await db.insert(reminders).values(key).onConflictDoNothing().returning();
      if (!added) continue;
      try {
        await publish({ ...key, sendAt: sendAt.toISOString() }, sendAt);
        queued++;
      } catch (error) {
        await db.delete(reminders).where(and(eq(reminders.bookingId, row.id), eq(reminders.endpoint, row.endpoint), eq(reminders.sendAt, sendAt)));
        throw error;
      }
    }
  }
  return queued;
}

/** "in 2 days", "in 3 hours", "in 40 min". */
function leavesIn(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `in ${hours} hour${hours > 1 ? "s" : ""}`;
  return `in ${Math.round(hours / 24)} days`;
}

/**
 * Sends a queued reminder if it still holds: the booking, its departure time and the device are
 * unchanged. So edits and deletes need no cancelling. Train number, time and station only.
 */
export async function sendReminder(message: ReminderMessage, send: Send = webPush): Promise<"sent" | "skipped" | "gone"> {
  const [row] = await db
    .select({ travelDate: bookings.travelDate, data: bookings.data, subscription: pushSubscriptions })
    .from(bookings)
    .innerJoin(pushSubscriptions, and(eq(pushSubscriptions.userId, bookings.userId), eq(pushSubscriptions.endpoint, message.endpoint)))
    .where(and(eq(bookings.id, message.bookingId), isNull(bookings.deletedAt)));
  const departs = row && departure(row.travelDate, row.data);
  if (!row || !departs || departs.getTime() <= Date.now()) return "skipped";
  if (!row.subscription.leadHours.some((h) => departs.getTime() - h * HOUR === new Date(message.sendAt).getTime())) return "skipped";

  const { serviceNumber, departureTime, origin, boardingAt } = row.data as Fields;
  const station = (boardingAt ?? origin)?.name ?? (boardingAt ?? origin)?.code;
  const payload = JSON.stringify({
    title: `${serviceNumber ? `Train ${serviceNumber}` : "Your train"} leaves ${leavesIn(departs.getTime() - Date.now())}`,
    body: [departureTime, station && `from ${station}`].filter(Boolean).join(" "),
    url: `/?ticket=${message.bookingId}`,
  });
  const { endpoint, p256dh, auth } = row.subscription;
  try {
    await send({ endpoint, keys: { p256dh, auth } }, payload, Math.max(60, Math.round((departs.getTime() - Date.now()) / 1000)));
    return "sent";
  } catch (error) {
    if (!(error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410))) throw error;
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)); // the device unsubscribed
    return "gone";
  }
}

/** Old reminder rows, once their trips have left. */
export const pruneReminders = () => db.delete(reminders).where(sql`${reminders.sendAt} < now() - interval '2 days'`);
