import type { z } from "zod";
import type { BookingInput, Schedule } from "@/lib/api/schemas";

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
}
