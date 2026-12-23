import type { components } from "@/lib/api/spec";
import { authClient } from "@/lib/auth-client";
import { api } from "./api";
import { db, getMeta, setMeta } from "./db";
import { MAP_CACHE } from "./map-cache";
import { disableReminders } from "./platform";

export type User = components["schemas"]["User"];

/** The signed-in user saved on this device, so the app opens offline. */
export const storedUser = () => getMeta<User>("user");

/**
 * Asks the server who is signed in. Null only when the server says signed out.
 * Offline or on a server error it returns the stored user, and throws when there is none.
 * A different user wipes this device first.
 */
export async function checkUser(): Promise<User | null> {
  const { data, response } = await api.GET("/me").catch(() => ({ data: undefined, response: undefined }));
  if (response?.status === 401) return null;
  if (!data) {
    const stored = await storedUser();
    if (stored) return stored;
    throw new Error("Could not reach the server");
  }
  const stored = await storedUser();
  if (stored && stored.id !== data.id) await wipeDevice();
  await setMeta("user", data);
  return data;
}

async function wipeDevice() {
  await disableReminders(true).catch(() => {}); // another user's trips must not notify this device
  await Promise.all([db.bookings, db.outbox, db.files, db.meta, db.schedules, db.routes].map((table) => table.clear()));
  await caches.delete(MAP_CACHE); // the saved map follows the user's trips
}

export async function signOut() {
  await disableReminders().catch(() => {}); // offline: the push service drops the device later
  await authClient.signOut();
  await wipeDevice();
}
