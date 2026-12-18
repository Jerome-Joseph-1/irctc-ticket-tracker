import { z } from "zod";
import type { ScheduleSource, Timetable } from "../types";
import sample from "./fixtures/railradar-12951.json";

export const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export const time = z.string().regex(/^\d\d:\d\d$/).optional();

const response = z.object({
  data: z.object({
    train: z.object({ name: z.string(), runDays: z.array(z.string()) }),
    route: z.array(
      z.object({
        station: z.object({ code: z.string(), name: z.string() }),
        isHalt: z.boolean().optional(),
        arrival: time,
        arrivalDay: z.int().optional(),
        departure: time,
        departureDay: z.int().optional(),
        coachPosition: z.string().optional(),
      }),
    ),
  }),
});

/** A RailRadar train details response (`haltsOnly=true`) as a timetable of halts. */
export function toTimetable(body: unknown): Timetable {
  const { train, route } = response.parse(body).data;
  return {
    serviceName: train.name,
    runsOn: DAYS.filter((day) => train.runDays.includes(day.toLowerCase())),
    stops: route
      .filter((stop) => stop.isHalt !== false)
      .map((stop, i) => ({
        seq: i + 1,
        place: { code: stop.station.code, name: stop.station.name.slice(0, 80) },
        arrival: stop.arrival ?? null,
        departure: stop.departure ?? null,
        dayOffset: (stop.arrivalDay ?? stop.departureDay ?? 1) - 1,
        ...(stop.coachPosition && { coaches: stop.coachPosition.split("-") }),
      })),
  };
}

/**
 * RailRadar (https://railradar.in/docs) when `RAILRADAR_API_KEY` is set. Without a key, local
 * development and tests get a sample with train 12951 only.
 */
export const railRadar: ScheduleSource = async (serviceNumber) => {
  const key = process.env.RAILRADAR_API_KEY;
  if (!key) return serviceNumber === "12951" ? toTimetable(sample) : null;
  if (!/^\d{5}$/.test(serviceNumber)) return null;
  const res = await fetch(`https://api.railradar.in/v1/trains/${serviceNumber}?haltsOnly=true`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`RailRadar answered ${res.status}`);
  return toTimetable(await res.json());
};
