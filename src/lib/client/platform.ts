import type { LeadHours } from "@/lib/api/schemas";
import { api } from "./api";
import { db, setMeta } from "./db";

/**
 * Opens a booking's PDF: the copy on this device, else a short-lived link from the server.
 * The window opens first, inside the tap, so browsers do not block it. Native shells replace this module.
 */
export async function openPdf(bookingId: string, sha256: string) {
  const win = window.open("", "_blank");
  const file = await db.files.get(sha256);
  if (file) {
    const url = URL.createObjectURL(file.blob);
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  }
  try {
    const { data } = await api.GET("/bookings/{bookingId}/document", { params: { path: { bookingId } } });
    if (data && win) win.location.href = data.url;
    if (!data) win?.close();
    return Boolean(data);
  } catch {
    win?.close();
    return false;
  }
}

const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Whether this browser can get reminders. On iPhone only once the app is on the Home Screen. */
export const canRemind = () =>
  Boolean(vapidKey) && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const pushSubscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();

/** Turns reminders on for this device, or changes the lead times. False when notifications are not allowed. */
export async function enableReminders(leadHours: LeadHours[]) {
  if ((await Notification.requestPermission()) !== "granted") return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey }));
  const { endpoint, keys } = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { response } = await api.PUT("/push/subscription", { body: { endpoint, keys, leadHours } });
  if (!response.ok) throw new Error(`Saving reminders failed: ${response.status}`);
  await setMeta("reminders", leadHours);
  return true;
}

/** Turns reminders off for this device. `local` skips the server, for a device that is being wiped. */
export async function disableReminders(local = false) {
  const subscription = canRemind() ? await pushSubscription() : null;
  if (subscription && !local) {
    const { response } = await api.DELETE("/push/subscription", { body: { endpoint: subscription.endpoint } });
    if (!response.ok) throw new Error(`Turning reminders off failed: ${response.status}`);
  }
  await subscription?.unsubscribe();
  await setMeta("reminders", null);
}
