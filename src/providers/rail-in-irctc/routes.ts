import { z } from "zod";
import type { RouteSource, Track } from "../types";
import sample from "./fixtures/railradar-12951-route.json";

const response = z.object({
  data: z.object({
    encodedPolyline: z.string().optional(),
    stops: z.array(z.object({ code: z.string(), name: z.string(), lat: z.number().optional(), lng: z.number().optional() })).default([]),
  }),
});

/** A RailRadar route geometry response (`format=polyline&stops=true`) as a track. */
function toTrack(body: unknown): Track | null {
  const { encodedPolyline, stops } = response.parse(body).data;
  if (!encodedPolyline) return null;
  return {
    path: encodedPolyline,
    places: stops.flatMap(({ code, name, lat, lng }) => (lat === undefined || lng === undefined ? [] : [{ code, name, lat, lng }])),
  };
}

/** RailRadar when `RAILRADAR_API_KEY` is set. Without a key: a sample with train 12951 only. */
export const railRadarRoute: RouteSource = async (serviceNumber) => {
  const key = process.env.RAILRADAR_API_KEY;
  if (!key) return serviceNumber === "12951" ? toTrack(sample) : null;
  if (!/^\d{5}$/.test(serviceNumber)) return null;
  const res = await fetch(`https://api.railradar.in/v1/trains/${serviceNumber}/route?format=polyline&stops=true`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`RailRadar answered ${res.status}`);
  return toTrack(await res.json());
};
