"use client";

import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, endOfMonth, format, parseISO, startOfWeek } from "date-fns";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LocalBooking } from "@/lib/client/db";
import { placeName, routeLabel } from "@/lib/client/format";
import { plusDays } from "@/lib/dates";
import { tone } from "./calendar";

/** What every view gets: tickets by day, the days it covers, and how to talk back to the calendar. */
export type ViewProps = {
  byDay: Map<string, LocalBooking[]>;
  months: Date[];
  today: string;
  /** Bumped by the Today button: the view scrolls back to today. */
  todaySignal: number;
  /** True while today is out of view, which fills the Today button. */
  onAway: (away: boolean) => void;
  onOpen: (id: string) => void;
};

const ISO = "yyyy-MM-dd";
const HOUR = 48;
export const hours = (time: string | null | undefined) => (time ? Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60 : null);
const sameYear = (date: Date, today: string) => date.getFullYear() === Number(today.slice(0, 4));

/** Every day from the first shown month to the end of the last. */
function allDays(months: Date[]) {
  const days: string[] = [];
  for (let d = months[0], end = endOfMonth(months.at(-1)!); d <= end; d = addDays(d, 1)) days.push(format(d, ISO));
  return days;
}

/** Scrolls `list` so the child matching `selector` is at the top. */
function scrollToChild(list: HTMLElement | null, selector: string, smooth: boolean) {
  const el = list?.querySelector<HTMLElement>(selector);
  if (list && el)
    list.scrollTo({
      top: el.offsetTop - 8,
      behavior: smooth ? "smooth" : "auto",
    });
}

/** Whether the child matching `selector` is outside the top of `list`. */
function isAway(list: HTMLElement | null, selector: string) {
  const el = list?.querySelector<HTMLElement>(selector);
  if (!list || !el) return false;
  const mid = list.scrollTop + 60;
  return !(el.offsetTop <= mid && el.offsetTop + el.offsetHeight > mid);
}

/** Runs `scroll` on mount without animation, and smoothly each time Today is tapped. */
function useTodayScroll(todaySignal: number, scroll: (smooth: boolean) => void) {
  const first = useRef(true);
  useLayoutEffect(() => {
    scroll(!first.current);
    first.current = false;
    // Only the signal moves the view; `scroll` changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todaySignal]);
}

export function WeekView({ byDay, months, today, todaySignal, onAway, onOpen }: ViewProps) {
  const list = useRef<HTMLDivElement>(null);
  const thisWeek = format(startOfWeek(parseISO(today)), ISO);
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (let start = startOfWeek(months[0]), end = endOfMonth(months.at(-1)!); start <= end; start = addDays(start, 7))
      out.push(Array.from({ length: 7 }, (_, i) => format(addDays(start, i), ISO)));
    return out;
  }, [months]);
  useTodayScroll(todaySignal, (smooth) => scrollToChild(list.current, `[data-week="${thisWeek}"]`, smooth));

  return (
    <div
      ref={list}
      onScroll={() => onAway(isAway(list.current, `[data-week="${thisWeek}"]`))}
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-grouped px-5 pb-5"
    >
      {weeks.map((days) => {
        const first = parseISO(days[0]);
        const last = parseISO(days[6]);
        const label = `${format(first, first.getMonth() === last.getMonth() ? "d" : "d MMM")} – ${format(last, sameYear(last, today) ? "d MMM" : "d MMM yyyy")}`;
        return (
          <section key={days[0]} data-week={days[0]} className="flex flex-col gap-1 pt-4">
            <h2 className={`mb-1 text-xl font-bold ${days[0] === thisWeek ? "text-today" : ""}`}>{label}</h2>
            {days.map((day) => {
              const isToday = day === today;
              return (
                <div key={day} className="grid min-h-11 grid-cols-[48px_1fr] items-start gap-3">
                  <div className="flex flex-col items-center pt-1">
                    <span className={`text-[13px] ${isToday ? "text-today" : "text-secondary"}`}>{format(parseISO(day), "EEE")}</span>
                    <span className={`text-xl font-bold ${isToday ? "text-today" : day < today ? "text-[#8e8e93]" : ""}`}>
                      {format(parseISO(day), "d")}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5 py-1">
                    {(byDay.get(day) ?? []).map((b) => {
                      const t = tone(b, today);
                      return (
                        <button
                          key={b.id}
                          onClick={() => onOpen(b.id)}
                          style={{ background: t.bg, color: t.fg }}
                          className="flex justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-[15px]"
                        >
                          <span className="truncate font-semibold">{routeLabel(b)}</span>
                          <span className="shrink-0 tabular-nums">{b.departureTime ?? ""}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/** Side-by-side lanes for tickets whose times overlap. */
export function lanes(items: LocalBooking[]) {
  const timed = items
    .map((b) => {
      const depart = hours(b.departureTime);
      const start = depart ?? 0;
      const arrive = hours(b.arrivalTime);
      // No departure time: a one-hour block at midnight. Overnight or unknown arrival: until midnight.
      const end = depart === null ? 1 : !b.arrivalDayOffset && arrive !== null && arrive > start ? arrive : 24;
      return { b, start, end };
    })
    .sort((x, y) => x.start - y.start);
  const ends: number[] = [];
  const placed = timed.map((t) => {
    let lane = ends.findIndex((end) => end <= t.start);
    if (lane < 0) lane = ends.push(t.end) - 1;
    else ends[lane] = t.end;
    return { ...t, lane };
  });
  const count = Math.max(1, ends.length);
  return placed.map((p) => {
    const overlaps = placed.some((o) => o !== p && o.start < p.end && p.start < o.end);
    return {
      ...p,
      left: overlaps ? (100 / count) * p.lane : 0,
      width: overlaps ? 100 / count : 100,
    };
  });
}

/** Day and 3 Days: columns that page sideways over a 24-hour timeline. */
export function DaysView({ columns, byDay, months, today, todaySignal, onAway, onOpen }: ViewProps & { columns: 1 | 3 }) {
  const days = useMemo(() => allDays(months), [months]);
  const head = useRef<HTMLDivElement>(null);
  const across = useRef<HTMLDivElement>(null);
  const down = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const colW = width / columns;
  const todayIndex = days.indexOf(today);
  const now = new TZDate(new Date(), "Asia/Kolkata");
  const nowTop = (now.getHours() + now.getMinutes() / 60) * HOUR;

  useLayoutEffect(() => {
    const el = across.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollToToday = (smooth: boolean) => {
    const behavior = smooth ? "smooth" : "auto";
    across.current?.scrollTo({ left: todayIndex * colW, behavior });
    const first = hours((byDay.get(today) ?? [])[0]?.departureTime) ?? nowTop / HOUR;
    down.current?.scrollTo({
      top: Math.max(0, Math.floor(first) - 1) * HOUR,
      behavior,
    });
  };
  // Jump to today once the column width is known, then glide there on each Today tap.
  const measured = colW > 0;
  useLayoutEffect(() => {
    if (measured) scrollToToday(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured]);
  useEffect(() => {
    if (todaySignal) scrollToToday(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todaySignal]);

  const onScroll = () => {
    const el = across.current;
    if (!el || !colW) return;
    if (head.current) head.current.scrollLeft = el.scrollLeft;
    onAway(Math.round(el.scrollLeft / colW) !== todayIndex);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div className="flex border-b-[0.5px] border-[#d1d1d6] pl-12">
        <div ref={head} className="flex min-w-0 flex-1 overflow-hidden">
          {days.map((day) => {
            const date = parseISO(day);
            const isToday = day === today;
            return (
              <div key={day} style={{ width: colW }} className="flex h-[52px] shrink-0 flex-col items-center justify-center">
                <span className={`text-xs ${isToday ? "text-today" : "text-secondary"}`}>{format(date, "EEE")}</span>
                <span
                  className={`flex h-[30px] min-w-[30px] items-center justify-center rounded-full px-1 text-[17px] font-bold ${isToday ? "bg-today text-white" : ""}`}
                >
                  {format(date, date.getDate() === 1 ? "d MMM" : "d")}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div ref={down} className="flex min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="relative w-12 shrink-0" style={{ height: 24 * HOUR }}>
          {Array.from({ length: 23 }, (_, i) => (
            <span key={i} style={{ top: (i + 1) * HOUR - 7 }} className="absolute right-2 text-xs text-secondary tabular-nums">
              {String(i + 1).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        <div
          ref={across}
          onScroll={onScroll}
          style={{ height: 24 * HOUR }}
          className="flex min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]"
        >
          {days.map((day) => (
            <div
              key={day}
              style={{ width: colW, height: 24 * HOUR }}
              className={`relative shrink-0 snap-start shadow-[inset_0.5px_0_0_#ececee] ${day < today ? "bg-[#fafafb]" : ""}`}
            >
              {lanes(byDay.get(day) ?? []).map(({ b, start, end, left, width }) => {
                const t = tone(b, today);
                return (
                  <button
                    key={b.id}
                    onClick={() => onOpen(b.id)}
                    style={{
                      top: start * HOUR,
                      height: Math.max(HOUR, (end - start) * HOUR),
                      left: `${left}%`,
                      width: `${width}%`,
                    }}
                    className="absolute p-0.5 text-left"
                  >
                    <span style={{ background: t.bg, color: t.fg }} className="flex h-full flex-col gap-0.5 overflow-hidden rounded-lg px-2 py-1.5">
                      <span className="text-[13px] font-bold tabular-nums">{b.departureTime ?? "No time"}</span>
                      <span className="text-[13px] leading-tight font-semibold">{routeLabel(b)}</span>
                      <span className="text-xs">{b.serviceNumber}</span>
                    </span>
                  </button>
                );
              })}
              {(byDay.get(plusDays(day, -1)) ?? [])
                .filter((b) => b.arrivalDayOffset === 1 && b.arrivalTime)
                .map((b) => {
                  const t = tone(b, today);
                  return (
                    <button key={`${b.id}-arrives`} onClick={() => onOpen(b.id)} style={{ height: Math.max(HOUR, hours(b.arrivalTime)! * HOUR) }} className="absolute inset-x-0 top-0 p-0.5 text-left">
                      <span style={{ background: t.bg, color: t.fg }} className="flex h-full flex-col gap-0.5 overflow-hidden rounded-lg px-2 py-1.5 opacity-80">
                        <span className="text-[13px] font-bold tabular-nums">until {b.arrivalTime}</span>
                        <span className="text-[13px] leading-tight font-semibold">{routeLabel(b)}</span>
                        <span className="text-xs">Arrives {placeName(b.destination)}</span>
                      </span>
                    </button>
                  );
                })}
              {day === today && <span style={{ top: nowTop }} className="absolute inset-x-0 h-0.5 bg-today" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Twelve months a year with trip counts. Tapping a month opens it in the Month view. */
export function YearView({
  byDay,
  months,
  today,
  todaySignal,
  onAway,
  onPickMonth,
}: Omit<ViewProps, "onOpen"> & { onPickMonth: (month: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const thisYear = today.slice(0, 4);
  const years = useMemo(() => {
    const first = months[0].getFullYear();
    return Array.from({ length: months.at(-1)!.getFullYear() - first + 1 }, (_, i) => first + i);
  }, [months]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const [day, items] of byDay) map.set(day.slice(0, 7), (map.get(day.slice(0, 7)) ?? 0) + items.length);
    return map;
  }, [byDay]);
  useTodayScroll(todaySignal, (smooth) => scrollToChild(list.current, `[data-year="${thisYear}"]`, smooth));

  return (
    <div
      ref={list}
      onScroll={() => onAway(isAway(list.current, `[data-year="${thisYear}"]`))}
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-grouped px-5 pb-5"
    >
      {years.map((year) => (
        <section key={year} data-year={year} className="flex flex-col gap-2.5 pt-4">
          <h2 className={`text-[28px] font-bold ${String(year) === thisYear ? "text-today" : ""}`}>{year}</h2>
          <div className="grid grid-cols-3 gap-2.5">
            {Array.from({ length: 12 }, (_, i) => {
              const key = format(addMonths(new Date(year, 0), i), "yyyy-MM");
              const count = counts.get(key) ?? 0;
              return (
                <button
                  key={key}
                  onClick={() => onPickMonth(key)}
                  className={`flex h-[76px] flex-col justify-between rounded-[14px] px-3.5 py-3 text-left ${count ? "bg-brand-soft text-brand-text" : "bg-white"}`}
                >
                  <span className="text-[17px] font-bold">{format(new Date(year, i), "MMM")}</span>
                  <span className="text-[15px] text-brand-text">{count ? `${count} trip${count > 1 ? "s" : ""}` : ""}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
