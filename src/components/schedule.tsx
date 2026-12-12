"use client";

import { format, parseISO } from "date-fns";
import { useState } from "react";
import type { Schedule as Timetable } from "@/lib/api/schemas";
import type { LocalBooking } from "@/lib/client/db";
import { placeName } from "@/lib/client/format";
import { useSchedule } from "@/lib/client/hooks";
import { plusDays } from "@/lib/dates";
import { Card } from "./ui";

/** Index of the first stop matching a place's code, or -1. */
const stopOf = (stops: Timetable["stops"], code: string | undefined, from = 0) =>
  code ? stops.findIndex((s, i) => i >= from && s.place.code === code) : -1;

/** The service's stops from the timetable, the traveller's part first. The ticket's own times stay above. */
export function Schedule({ booking }: { booking: LocalBooking }) {
  const schedule = useSchedule(booking.kind, booking.serviceNumber);
  const [all, setAll] = useState(false);
  if (!schedule) return null;

  const stops = schedule.stops;
  const board = stopOf(stops, (booking.boardingAt ?? booking.origin)?.code);
  const leave = stopOf(stops, booking.destination?.code, Math.max(board, 0));
  const mine = board >= 0 && leave > board;
  const shown = mine && !all ? stops.slice(board, leave + 1) : stops;
  // The service's start date, so each stop can show its weekday when it falls on another day.
  const start = mine && booking.travelDate ? plusDays(booking.travelDate, -stops[board].dayOffset) : null;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[22px] font-bold">Schedule</h2>
        {mine && (
          <button onClick={() => setAll(!all)} className="text-[15px] text-link">
            {all ? "Your stops" : `All ${stops.length} stops`}
          </button>
        )}
      </div>
      <Card className="px-4 py-1.5">
        {shown.map((stop) => {
          const index = stops.indexOf(stop);
          const yours = !mine || (index >= board && index <= leave);
          const time = index === leave || !stop.departure ? stop.arrival : stop.departure;
          const date = start ? plusDays(start, stop.dayOffset) : null;
          return (
            <div key={stop.seq} className={`flex min-h-11 items-center gap-3 ${yours ? "" : "text-secondary"}`}>
              <span className={`w-12 text-[17px] tabular-nums ${index === board || index === leave ? "font-bold" : ""}`}>{time ?? ""}</span>
              <span className="relative flex h-11 w-3 justify-center">
                <span className={`absolute inset-y-0 w-0.5 ${yours ? "bg-brand" : "bg-separator"} ${stop === stops[0] ? "top-1/2" : ""} ${stop === stops.at(-1) ? "bottom-1/2" : ""}`} />
                <span className={`relative mt-[18px] size-2 rounded-full ${yours ? "bg-brand" : "bg-separator"}`} />
              </span>
              <span className={`min-w-0 flex-1 truncate text-[17px] ${index === board || index === leave ? "font-semibold" : ""}`}>{placeName(stop.place)}</span>
              {date && date !== booking.travelDate && <span className="text-[13px] text-secondary">{format(parseISO(date), "EEE")}</span>}
            </div>
          );
        })}
      </Card>
      <span className="px-1 text-[13px] text-secondary">
        Timetable updated {format(parseISO(schedule.fetchedAt), "d MMM")}. Platforms and delays can change on the day.
      </span>
    </div>
  );
}
