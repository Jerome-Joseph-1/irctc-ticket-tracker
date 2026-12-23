"use client";

import { format, parseISO } from "date-fns";
import { useEffect, useRef, useState } from "react";
import type { Schedule as Timetable } from "@/lib/api/schemas";
import type { LocalBooking } from "@/lib/client/db";
import { placeName } from "@/lib/client/format";
import { useSchedule } from "@/lib/client/hooks";
import { plusDays } from "@/lib/dates";
import { RouteMapButton } from "./route-map";
import { Card } from "./ui";

/** Index of the first stop matching a place's code, or -1. */
const stopOf = (stops: Timetable["stops"], code: string | undefined, from = 0) =>
  code ? stops.findIndex((s, i) => i >= from && s.place.code === code) : -1;

/** The timetable, and where the traveller boards and leaves in it. `mine` is false when either stop is not found. */
export function useStops(booking: LocalBooking | undefined) {
  const schedule = useSchedule(booking?.kind ?? "", booking?.serviceNumber);
  if (!schedule || !booking) return null;
  const stops = schedule.stops;
  const board = stopOf(stops, (booking.boardingAt ?? booking.origin)?.code);
  const leave = stopOf(stops, booking.destination?.code, Math.max(board, 0));
  const mine = board >= 0 && leave > board;
  // The order the train has where the traveller boards: it can change where the train reverses.
  const coaches = stops[mine ? board : 0]?.coaches ?? [];
  // The date the service starts its run: the traveller may board on a later day of it.
  const start = mine && booking.travelDate ? plusDays(booking.travelDate, -stops[board].dayOffset) : null;
  return { schedule, stops, board, leave, mine, coaches, start };
}

/** The traveller's coaches, from each traveller's latest status. */
export const coachesOf = (booking: LocalBooking) => [
  ...new Set((booking.travellers ?? []).map((t) => (t.currentStatus ?? t.bookingStatus)?.coach).filter((coach): coach is string => !!coach)),
];

/**
 * Coach position: the coaches in order from the front, numbered from the engine, with `yours` in green.
 * Scrolls sideways to the first of `yours`.
 */
export function Coaches({ coaches, yours = [] }: { coaches: string[]; yours?: string[] }) {
  const first = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const coach = first.current;
    if (coach) coach.parentElement!.scrollLeft = coach.offsetLeft - coach.parentElement!.offsetLeft - (coach.parentElement!.clientWidth - coach.offsetWidth) / 2;
  }, [coaches]);
  const engine = coaches[0] === "ENG";
  const number = (i: number) => (engine ? i : i + 1);
  const mine = coaches.flatMap((coach, i) => (yours.includes(coach) ? [`${coach} is coach ${number(i)}`] : []));
  const firstMine = coaches.findIndex((coach) => yours.includes(coach));
  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Coach position" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {coaches.map((coach, i) => {
          const yoursHere = yours.includes(coach);
          const front = engine && i === 0;
          return (
            <li key={i} ref={i === firstMine ? first : undefined} aria-current={yoursHere || undefined} className="flex shrink-0 flex-col items-center gap-0.5">
              <span className="text-[11px] text-secondary tabular-nums">{front ? "" : number(i)}</span>
              <span
                className={`flex h-8 min-w-11 items-center justify-center rounded-md px-1.5 text-[13px] font-semibold ${front ? "rounded-l-2xl bg-label text-white" : yoursHere ? "bg-brand text-white" : "bg-grouped"}`}
              >
                {coach}
              </span>
            </li>
          );
        })}
      </ol>
      <span className="text-[13px] text-secondary">
        {mine.length ? `${mine.join(", ")} from the ${engine ? "engine" : "front"}. ` : ""}Coach order can change on the day.
      </span>
    </div>
  );
}

/** Stops with arrival and departure times; the `board` and `leave` stops (indexes in `stops`, or -1), and the time that matters at each, in bold. */
export function StopList({ stops, shown = stops, board, leave }: { stops: Timetable["stops"]; shown?: Timetable["stops"]; board: number; leave: number }) {
  return (
    <div className="flex flex-col">
      {shown.map((stop, i) => {
        const index = stops.indexOf(stop);
        const yours = index === board || index === leave;
        return (
          <div key={stop.seq} className="relative grid grid-cols-[22px_1fr_56px_56px] items-center gap-2 py-[7px]">
            {i < shown.length - 1 && <span className="absolute top-5 -bottom-3.5 left-1.5 w-0.5 bg-[#bfe6cc]" />}
            <span className={`relative size-3.5 rounded-full border-2 ${yours ? "border-brand bg-brand" : "border-[#c7c7cc] bg-white"}`} />
            <span className={`truncate text-[15px] ${yours ? "font-bold" : ""}`}>{placeName(stop.place)}</span>
            <span className={`text-right text-sm tabular-nums ${index === leave ? "font-bold" : "text-secondary"}`}>{stop.arrival ?? "—"}</span>
            <span className={`text-right text-sm tabular-nums ${index === board ? "font-bold" : index === leave ? "text-secondary" : ""}`}>{stop.departure ?? "—"}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Desktop: the traveller's stops in one card, with arrival and departure times. */
export function ScheduleCard({ booking }: { booking: LocalBooking }) {
  const found = useStops(booking);
  const [all, setAll] = useState(false);
  if (!found) return null;
  const { schedule, stops, board, leave, mine, start } = found;
  const shown = mine && !all ? stops.slice(board, leave + 1) : stops;
  const nextDay = mine ? shown.find((stop) => stop.dayOffset > stops[board].dayOffset) : undefined;
  return (
    <section className="flex flex-col gap-2 card px-5 py-[18px]">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">Schedule</h2>
        <span className="text-[13px] text-secondary">Arr · Dep</span>
      </div>
      <StopList stops={stops} shown={shown} board={mine ? board : -1} leave={mine ? leave : -1} />
      <span className="text-[13px] text-secondary">
        {mine && !all && `Showing your 2 stops and ${leave - board - 1} between.${nextDay ? ` Day ${nextDay.dayOffset - stops[board].dayOffset + 1} starts at ${placeName(nextDay.place)}.` : ""} `}
        {mine && (
          <button onClick={() => setAll(!all)} className="font-semibold text-link">
            {all ? "Your stops" : `All ${stops.length} stops`}
          </button>
        )}
      </span>
      <RouteMapButton schedule={schedule} trip={mine ? { board, leave } : undefined} start={start} className="mt-1 h-10 rounded-xl bg-grouped text-[15px] font-semibold" />
    </section>
  );
}

/** The service's stops from the timetable, the traveller's part first. The ticket's own times stay above. */
export function Schedule({ booking }: { booking: LocalBooking }) {
  const found = useStops(booking);
  const [all, setAll] = useState(false);
  if (!found) return null;

  const { schedule, stops, board, leave, mine, start } = found;
  const shown = mine && !all ? stops.slice(board, leave + 1) : stops;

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
        <div className="flex gap-2 pt-1.5 text-xs font-semibold text-secondary">
          <span className="w-12">Arrives</span>
          <span className="w-12">Departs</span>
        </div>
        {shown.map((stop) => {
          const index = stops.indexOf(stop);
          const yours = !mine || (index >= board && index <= leave);
          // A stop shows its weekday when it falls on another day.
          const date = start ? plusDays(start, stop.dayOffset) : null;
          return (
            <div key={stop.seq} className={`flex min-h-11 items-center gap-2 ${yours ? "" : "text-secondary"}`}>
              <span className={`w-12 text-[17px] tabular-nums ${index === leave ? "font-bold" : "text-secondary"}`}>{stop.arrival ?? "—"}</span>
              <span className={`w-12 text-[17px] tabular-nums ${index === board ? "font-bold" : index === leave ? "text-secondary" : ""}`}>{stop.departure ?? "—"}</span>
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
      <RouteMapButton schedule={schedule} trip={mine ? { board, leave } : undefined} start={start} className="h-[52px] rounded-[14px] bg-white text-[17px]" />
      <span className="px-1 text-[13px] text-secondary">
        Timetable updated {format(parseISO(schedule.fetchedAt), "d MMM")}. Platforms and delays can change on the day.
      </span>
    </div>
  );
}
