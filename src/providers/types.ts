import type { z } from "zod";
import type { BookingInput, Place, Route, Schedule, ServiceMatch } from "@/lib/api/schemas";

/** A piece of text on a PDF page. `y` grows downwards. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  w: number;
}

/** Fields read from a ticket. Anything not found is left out. */
export type ParsedTicket = Omit<BookingInput, "kind" | "fieldSources">;

/** A service's timetable as its source gives it. */
export type Timetable = Pick<Schedule, "serviceName" | "runsOn" | "stops">;

/** Server only. A service's timetable, or null when the source does not know it. Throws when the source is down. */
export type ScheduleSource = (serviceNumber: string) => Promise<Timetable | null>;

/** Where a service runs, as its source gives it. */
export type Track = Pick<Route, "path" | "places">;

/** Server only. Where a service runs, or null when the source has no route for it. Throws when the source is down. */
export type RouteSource = (serviceNumber: string) => Promise<Track | null>;

/** Server only. Looks services and places up at the provider's source. Throws when the source is down. */
export interface Finder {
  /** Services whose number or name matches `query`. */
  services: (query: string) => Promise<ServiceMatch[]>;
  /** Services that run from one place to the other, with their times there. */
  between: (from: string, to: string) => Promise<ServiceMatch[]>;
  /** Places whose code or name matches `query`. */
  places: (query: string) => Promise<Place[]>;
}

/** One ticket type. Registered in `src/providers/index.ts`. Core code never imports a provider directly. */
export interface Provider {
  kind: string;
  label: string;
  /** Provider-specific fields stored in `details`. */
  details: z.ZodType<Record<string, unknown>>;
  /** Reads a ticket PDF's text, or returns null when the PDF is not this provider's ticket. */
  parse?: (items: TextItem[]) => ParsedTicket | null;
  /** Loads the timetable source on the server only, so it stays out of the app bundle. */
  schedules?: () => Promise<ScheduleSource>;
  /** Loads the source of routes for the map, on the server only. */
  routes?: () => Promise<RouteSource>;
  /** Loads the search for any service's timetable, on the server only. */
  finder?: () => Promise<Finder>;
}
