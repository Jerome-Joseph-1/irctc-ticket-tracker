import type { components } from "@/lib/api/spec";
import { authClient } from "@/lib/auth-client";
import { api } from "./api";
import { db, getMeta, setMeta } from "./db";

export type User = components["schemas"]["User"];

/** The signed-in user saved on this device, so the app opens offline. */
export const storedUser = () => getMeta<User>("user");

/**
 * Asks the server who is signed in. Returns the stored user when offline, null when signed out.
 * A different user wipes this device first.
 */
export async function checkUser(): Promise<User | null> {
  try {
    const { data } = await api.GET("/me");
    if (!data) return null;
    const stored = await storedUser();
    if (stored && stored.id !== data.id) await wipeDevice();
    await setMeta("user", data);
    return data;
  } catch {
    return (await storedUser()) ?? null;
  }
}

async function wipeDevice() {
  await Promise.all([db.bookings, db.outbox, db.files, db.meta].map((table) => table.clear()));
}

export async function signOut() {
  await authClient.signOut();
  await wipeDevice();
}
