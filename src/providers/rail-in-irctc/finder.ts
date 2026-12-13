import { z } from "zod";
import type { Place, ServiceMatch } from "@/lib/api/schemas";
import type { Finder } from "../types";
import sample from "./fixtures/railradar-12951.json";
import { DAYS, time, toTimetable } from "./schedules";

const DAY_SECONDS = 24 * 60 * 60;
const runsOn = (runDays: string[]) => DAYS.filter((day) => runDays.includes(day.toLowerCase()));

/** Every word of the query is in the name, or the query starts the number. */
function matches(query: string, number: string, name: string) {
  const q = query.toLowerCase();
  return number.startsWith(q) || q.split(/\s+/).every((word) => name.toLowerCase().includes(word));
}

/** The best 50: numbers that start with the query first, then by number. */
const best = (query: string, found: ServiceMatch[]) =>
  found
    .sort((a, b) => Number(!a.serviceNumber.startsWith(query)) - Number(!b.serviceNumber.startsWith(query)) || a.serviceNumber.localeCompare(b.serviceNumber))
    .slice(0, 50);

const end = z.object({ code: z.string(), name: z.string(), day: z.int().min(1) });
const between = z.object({
  data: z.object({
    trains: z.array(
      z.object({
        train: z.object({ number: z.string(), name: z.string(), runDays: z.array(z.string()) }),
        from: end.extend({ departure: time.unwrap() }),
        to: end.extend({ arrival: time.unwrap() }),
      }),
    ),
  }),
});
const trains = z.object({ data: z.record(z.string(), z.string()) });
const stations = z.object({ data: z.array(z.object({ code: z.string(), name: z.string() })) });

const place = (p: { code: string; name: string }): Place => ({ code: p.code, name: p.name.slice(0, 80) });

/** RailRadar (https://railradar.in/docs). Answers are cached on the server for a day. */
function railRadar(key: string): Finder {
  async function get<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
    const res = await fetch(`https://api.railradar.in/v1${path}`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: DAY_SECONDS },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`RailRadar answered ${res.status}`);
    return schema.parse(await res.json());
  }
  return {
    async services(query) {
      const all = (await get("/lookup/trains", trains))?.data ?? {};
      const found = Object.entries(all).filter(([number, name]) => matches(query, number, name));
      return best(query, found.map(([serviceNumber, serviceName]) => ({ serviceNumber, serviceName })));
    },
    async between(from, to) {
      const found = (await get(`/trains/between/${encodeURIComponent(from)}/${encodeURIComponent(to)}`, between))?.data.trains ?? [];
      return found
        .map((t) => ({
          serviceNumber: t.train.number,
          serviceName: t.train.name,
          runsOn: runsOn(t.train.runDays),
          from: { place: place(t.from), time: t.from.departure, dayOffset: t.from.day - 1 },
          to: { place: place(t.to), time: t.to.arrival, dayOffset: t.to.day - 1 },
        }))
        .sort((a, b) => a.from.time.localeCompare(b.from.time))
        .slice(0, 50);
    },
    async places(query) {
      const found = (await get(`/lookup/search/stations?q=${encodeURIComponent(query)}&limit=10`, stations))?.data ?? [];
      return found.map(place);
    },
  };
}

/** Without a key, local development and tests search the sample: train 12951 and its stops. */
function fromSample(): Finder {
  const { serviceName = "", runsOn, stops } = toTimetable(sample);
  const service = { serviceNumber: "12951", serviceName, runsOn };
  return {
    services: async (query) => (matches(query, service.serviceNumber, serviceName) ? [service] : []),
    async between(from, to) {
      const board = stops.find((s) => s.place.code === from.toUpperCase());
      const leave = stops.find((s) => s.place.code === to.toUpperCase());
      if (!board?.departure || !leave?.arrival || leave.seq <= board.seq) return [];
      return [
        {
          ...service,
          from: { place: board.place, time: board.departure, dayOffset: board.dayOffset },
          to: { place: leave.place, time: leave.arrival, dayOffset: leave.dayOffset },
        },
      ];
    },
    places: async (query) => stops.map((s) => s.place).filter((p) => matches(query, p.code!.toLowerCase(), p.name!)),
  };
}

export const finder = (): Finder => {
  const key = process.env.RAILRADAR_API_KEY;
  return key ? railRadar(key) : fromSample();
};
