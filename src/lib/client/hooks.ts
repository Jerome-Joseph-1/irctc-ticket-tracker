import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { db, type LocalBooking } from "./db";
import { saveRoutes, syncStatus } from "./sync";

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

/** Where a service runs, from this device. Downloaded first when the device lacks it. */
export function useRoute(kind: string, serviceNumber: string) {
  const { error, isLoading } = useSWR(["route", kind, serviceNumber], () => saveRoutes(kind, [serviceNumber]));
  const route = useLiveQuery(() => db.routes.get([kind, serviceNumber]), [kind, serviceNumber]);
  return { route, error, isLoading };
}

const wide = "(min-width: 1024px)";
const onWide = (change: () => void) => {
  const query = matchMedia(wide);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/** True on screens 1024 px and wider, which get the desktop layout: sidebar, panes and dialogs. */
export const useDesktop = () => useSyncExternalStore(onWide, () => matchMedia(wide).matches, () => false);

/** The current time, updated every minute. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
