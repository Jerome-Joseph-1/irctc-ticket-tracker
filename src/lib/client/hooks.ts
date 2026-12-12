import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";
import { db, type LocalBooking } from "./db";
import { syncStatus } from "./sync";

const byTime = (a: LocalBooking, b: LocalBooking) =>
  `${a.travelDate ?? "9999"}${a.departureTime ?? ""}`.localeCompare(`${b.travelDate ?? "9999"}${b.departureTime ?? ""}`);

/** Every booking on this device, oldest first, undated last. Updates live. */
export const useBookings = () => useLiveQuery(async () => (await db.bookings.toArray()).sort(byTime), []);

export const useBooking = (id: string) => useLiveQuery(() => db.bookings.get(id), [id]);

/** Whether this booking's PDF is on the device. */
export const useHasFile = (sha: string | undefined) =>
  useLiveQuery(async () => Boolean(sha && (await db.files.get(sha))), [sha]);

export const useSyncStatus = () => useSyncExternalStore(syncStatus.subscribe, syncStatus.get, () => "idle" as const);

/** The timetable kept on this device for a booking's service, if any. */
export const useSchedule = (kind: string, serviceNumber: string | null | undefined) =>
  useLiveQuery(async () => (serviceNumber ? (await db.schedules.get([kind, serviceNumber])) ?? null : null), [kind, serviceNumber]);
