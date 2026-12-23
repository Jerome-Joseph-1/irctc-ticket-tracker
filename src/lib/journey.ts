import { format, parseISO } from "date-fns";
import type { Route, Schedule } from "@/lib/api/schemas";
import { instantInIndia, plusDays, todayInIndia } from "@/lib/dates";

/** Longitude, latitude. */
export type Point = [number, number];
type Stop = Schedule["stops"][number];

/** A stop on the map. `at` is the nearest point of the path, as an index. */
export interface PlacedStop {
  stop: Stop;
  point: Point;
  at: number;
}

/** Kilometres between two points, on a flat map: exact enough between neighbours on a track. */
function km(a: Point, b: Point) {
  const rad = Math.PI / 180;
  return 6371 * rad * Math.hypot((b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * rad), b[1] - a[1]);
}

/**
 * The stops whose place is known, in order along the path. A path can pass a place twice, where the
 * train reverses, so each stop takes the first pass after the stop before it.
 */
export function placeStops(stops: Stop[], path: Point[], places: Route["places"]): PlacedStop[] {
  const known = new Map(places.map((p) => [p.code, [p.lng, p.lat] as Point]));
  let from = 0;
  return stops.flatMap((stop) => {
    const point = known.get(stop.place.code ?? "");
    if (!point) return [];
    const away = path.slice(from).map((p) => km(point, p));
    const near = Math.min(...away) + 0.3;
    let i = away.findIndex((d) => d <= near);
    while (away[i + 1] < away[i]) i++;
    from += i;
    return [{ stop, point, at: from }];
  });
}

/** The point a share (0 to 1) of the way along the path from one index to another. */
function along(path: Point[], from: number, to: number, share: number): Point {
  const part = path.slice(from, to + 1);
  const steps = part.slice(1).map((p, i) => km(part[i], p));
  let left = steps.reduce((sum, step) => sum + step, 0) * share;
  for (const [i, step] of steps.entries()) {
    if (left <= step && step) {
      const [a, b] = [part[i], part[i + 1]];
      return [a[0] + ((b[0] - a[0]) * left) / step, a[1] + ((b[1] - a[1]) * left) / step];
    }
    left -= step;
  }
  return part[part.length - 1];
}

/** When a run that starts on `start` arrives at and leaves a stop. The last stop is left as it is reached. */
function times({ arrival, departure, dayOffset }: Stop, start: string) {
  const at = (time: string, days = 0) => instantInIndia(plusDays(start, dayOffset + days), time).getTime();
  const arrives = at((arrival ?? departure)!);
  return { arrives, leaves: departure ? at(departure, arrival && departure < arrival ? 1 : 0) : arrives };
}

export interface Position {
  point: Point;
  /** The stop the train stands at or last left. */
  last: Stop;
  /** The stop it is on its way to. Absent while it stands at `last`. */
  next?: Stop;
}

/** Where a run that starts on `start` should be by its timetable, or null when it is not running. */
export function positionAt(placed: PlacedStop[], path: Point[], start: string, now: number): Position | null {
  const timed = placed.filter(({ stop }) => stop.arrival || stop.departure).map((p) => ({ ...p, ...times(p.stop, start) }));
  const i = timed.findLastIndex((p) => p.arrives <= now);
  if (i < 0) return null;
  const [last, next] = [timed[i], timed[i + 1]];
  if (now <= last.leaves) return { point: last.point, last: last.stop };
  if (!next) return null;
  return { point: along(path, last.at, next.at, (now - last.leaves) / (next.arrives - last.leaves)), last: last.stop, next: next.stop };
}

/** The start dates whose run can be on its way now: a train of several days has more than one. */
export function currentRuns({ stops, runsOn }: Pick<Schedule, "stops" | "runsOn">, now: number) {
  const today = todayInIndia(new Date(now));
  return Array.from({ length: stops[stops.length - 1].dayOffset + 1 }, (_, days) => plusDays(today, -days)).filter(
    (start) => !runsOn?.length || (runsOn as string[]).includes(format(parseISO(start), "EEE").toUpperCase()),
  );
}
