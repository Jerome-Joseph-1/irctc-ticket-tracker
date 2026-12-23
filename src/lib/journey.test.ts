import { decode } from "@mapbox/polyline";
import { describe, expect, it } from "vitest";
import { currentRuns, placeStops, type Point, positionAt } from "@/lib/journey";
import track from "@/providers/rail-in-irctc/fixtures/railradar-12951-route.json";
import timetable from "@/providers/rail-in-irctc/fixtures/railradar-12951.json";
import { toTimetable } from "@/providers/rail-in-irctc/schedules";

const { stops } = toTimetable(timetable);
const path = decode(track.data.encodedPolyline).map(([lat, lng]): Point => [lng, lat]);
const placed = placeStops(stops, path, track.data.stops);
const at = (time: string) => positionAt(placed, path, "2026-12-22", new Date(`${time}:00+05:30`).getTime());
const code = (time: string) => [at(time)?.last.place.code, at(time)?.next?.place.code];

describe("position by the timetable", () => {
  it("places every stop on the path, in order", () => {
    expect(placed.map((p) => p.stop.place.code)).toEqual(["MMCT", "BVI", "ST", "BRC", "RTM", "NAD", "KOTA", "NDLS"]);
    expect(placed.map((p) => p.at)).toEqual(placed.map((p) => p.at).toSorted((a, b) => a - b));
    for (const { point, at: i } of placed) expect(Math.hypot(point[0] - path[i][0], point[1] - path[i][1])).toBeLessThan(0.005);
  });

  it("stands at a stop, moves between stops, and crosses midnight", () => {
    expect(code("2026-12-22T21:10")).toEqual(["BRC", undefined]);
    expect(code("2026-12-22T20:27")).toEqual(["ST", "BRC"]);
    expect(code("2026-12-23T00:10")).toEqual(["BRC", "RTM"]);
    const { point } = at("2026-12-22T20:27")!; // halfway in time from Surat (21.2 N) to Vadodara (22.3 N)
    expect(point[1]).toBeGreaterThan(21.6);
    expect(point[1]).toBeLessThan(21.9);
  });

  it("is nowhere before the run starts and after it ends", () => {
    expect(at("2026-12-22T16:59")).toBeNull();
    expect(at("2026-12-22T17:00")?.last.place.code).toBe("MMCT");
    expect(at("2026-12-23T08:32")?.last.place.code).toBe("NDLS");
    expect(at("2026-12-23T08:33")).toBeNull();
  });

  it("takes the first pass at a place the train comes back through", () => {
    const back: Point[] = [[77, 10], [77, 11], [77, 12], [77, 11], [78, 11]];
    const stop = (c: string, seq: number) => ({ seq, place: { code: c }, arrival: null, departure: null, dayOffset: 0 });
    const places = [{ code: "A", name: "A", lng: 77, lat: 10 }, { code: "B", name: "B", lng: 77, lat: 11 }, { code: "C", name: "C", lng: 77, lat: 12 }, { code: "D", name: "D", lng: 78, lat: 11 }];
    expect(placeStops(["A", "B", "C", "D"].map(stop), back, places).map((p) => p.at)).toEqual([0, 1, 2, 4]);
  });

  it("looks for runs that started on earlier days, on the days the train runs", () => {
    const now = new Date("2026-12-23T01:00:00+05:30").getTime(); // a Wednesday
    expect(currentRuns({ stops, runsOn: [] }, now)).toEqual(["2026-12-23", "2026-12-22"]);
    expect(currentRuns({ stops, runsOn: ["TUE"] }, now)).toEqual(["2026-12-22"]);
  });
});
