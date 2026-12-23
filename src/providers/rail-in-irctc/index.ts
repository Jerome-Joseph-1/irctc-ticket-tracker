import { z } from "zod";
import type { Provider } from "../types";
import { parse } from "./parse";

export const irctc: Provider = {
  kind: "rail.in.irctc",
  label: "Indian Railways (IRCTC)",
  details: z.strictObject({
    quota: z.string().max(40).nullish(),
    distanceKm: z.int().min(0).max(10000).nullish(),
    bookedAt: z.string().max(40).nullish(),
    startDate: z.iso.date().nullish(),
  }),
  parse,
  schedules: () => import("./schedules").then((m) => m.railRadar),
  routes: () => import("./routes").then((m) => m.railRadarRoute),
  finder: () => import("./finder").then((m) => m.finder()),
};
