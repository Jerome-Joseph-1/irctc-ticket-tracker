"use client";

import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { LocalBooking } from "@/lib/client/db";
import { dayWord, isConfirmed, leavesIn, placeName, routeLabel, seatLabel, statusWord } from "@/lib/client/format";
import { useNow } from "@/lib/client/hooks";
import { openPdf } from "@/lib/client/platform";
import { instantInIndia, plusDays } from "@/lib/dates";
import { VIEWS, type View, tone, useCalendarDays } from "./calendar";
import { hours, lanes, YearView } from "./calendar-views";
import { Icon, paths } from "./ui";

const ISO = "yyyy-MM-dd";

/** "MMCT → NDLS", or the route in words when a code is missing. */
const codes = (b: LocalBooking) => {
  const from = (b.boardingAt ?? b.origin)?.code;
  return from && b.destination?.code ? `${from}\u2009→\u2009${b.destination.code}` : routeLabel(b);
};
const arrivalDay = (b: LocalBooking) => (b.travelDate && b.arrivalDayOffset ? format(parseISO(plusDays(b.travelDate, b.arrivalDayOffset)), " EEE") : "");
const statusOf = (t: NonNullable<LocalBooking["travellers"]>[number]) => t.currentStatus ?? t.bookingStatus;
/** "B4 32, 33" when confirmed, else the first waiting status, like "WL 12". */
function seats(b: LocalBooking) {
  const people = b.travellers ?? [];
  if (!isConfirmed(b)) return seatLabel(people.map(statusOf).find((s) => s?.status && s.status !== "CNF"));
  return people.map((t) => seatLabel(statusOf(t)).replace(/^CNF · /, "")).filter((seat) => seat && seat !== "CNF").slice(0, 2).join(", ");
}

async function openTicket(b: LocalBooking) {
  if (b.document && !(await openPdf(b.id, b.document.sha256))) toast("The PDF is not on this device. Connect to the internet to open it.");
}

const chipClass = "flex h-6 items-center rounded-full px-2.5 text-[12.5px] whitespace-nowrap";

/** Beside the month: the next trip up front, trips still waiting for a seat, and what comes after. */
function Upcoming({ bookings, today, onOpen, onAdd }: { bookings: LocalBooking[]; today: string; onOpen: (id: string) => void; onAdd: () => void }) {
  const now = useNow();
  const ahead = bookings.filter((b) => b.travelDate && (b.travelDate > today || (b.travelDate === today && (!b.departureTime || instantInIndia(b.travelDate, b.departureTime).getTime() > now))));
  const [next, ...rest] = ahead;
  const waiting = ahead.filter((b) => !isConfirmed(b));
  if (!next)
    return (
      <aside aria-label="Upcoming" className="flex w-[340px] shrink-0 flex-col gap-3.5">
        <div className="card flex flex-col items-start gap-3 p-5">
          <span className="text-[15px] font-semibold">No upcoming trips</span>
          <span className="text-sm text-secondary">Add a ticket and it shows here, ready to open offline.</span>
          <button onClick={onAdd} className="h-10 rounded-xl bg-brand px-4 text-[15px] font-semibold text-white shadow-press-green active:translate-y-[3px] active:shadow-none">
            Add ticket
          </button>
        </div>
      </aside>
    );
  const people = next.travellers ?? [];
  const nextSeats = seats(next);
  const t = tone(next, today);
  const left = leavesIn(next, now, today);
  return (
    <aside aria-label="Upcoming" className="flex w-[300px] min-[1400px]:w-[340px] shrink-0 flex-col gap-3.5 overflow-y-auto px-1 pb-2">
      <button
        onClick={() => onOpen(next.id)}
        aria-label={`Next trip: ${routeLabel(next)}`}
        className="flex flex-col gap-3 rounded-2xl bg-white px-[18px] py-4 text-left shadow-raised transition-[translate,box-shadow] duration-150 hover:-translate-y-0.5 hover:filter-none!"
      >
        <span className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-[0.04em] text-brand-text uppercase">Next trip · {dayWord(next.travelDate!, today)}</span>
          <span className="flex-1" />
          {left && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-text">{left}</span>}
        </span>
        <span className="grid grid-cols-[auto_1fr_auto] items-end gap-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="text-[28px] font-bold tracking-tight tabular-nums">{next.departureTime ?? "—"}</span>
            <span className="truncate text-[13px] font-semibold">{placeName(next.boardingAt ?? next.origin)}</span>
          </span>
          <span className="mb-[26px] h-0.5 bg-[#bfe6cc]" />
          <span className="flex min-w-0 flex-col text-right">
            <span className="text-[28px] font-bold tracking-tight tabular-nums">{next.arrivalTime ?? "—"}</span>
            <span className="truncate text-[13px] font-semibold">
              {placeName(next.destination)}
              {arrivalDay(next) && ` ·${arrivalDay(next)}`}
            </span>
          </span>
        </span>
        <span className="flex flex-wrap gap-1.5">
          {next.serviceNumber && <span className={`${chipClass} bg-grouped font-medium`}>{[next.serviceNumber, next.serviceName].filter(Boolean).join(" ")}</span>}
          {next.travelClass && <span className={`${chipClass} bg-grouped font-medium`}>{next.travelClass}</span>}
          {nextSeats && (
            <span className={`${chipClass} font-semibold`} style={{ background: t.bg, color: t.fg }}>
              {nextSeats}
              {people.length > 1 && ` · ${people.length} people`}
            </span>
          )}
        </span>
      </button>
      {next.document && (
        <button
          onClick={() => openTicket(next)}
          className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-link text-[15px] font-semibold text-white shadow-press-blue transition-[translate,box-shadow] duration-75 active:translate-y-[3px] active:shadow-none"
        >
          <Icon d={paths.pdf} size={17} />
          {next.travelDate === today ? "Open today's ticket" : "Open ticket"}
        </button>
      )}
      {!!waiting.length && (
        <div className="flex gap-2.5 rounded-xl bg-attention-soft px-3.5 py-3 text-[13px] text-attention-text shadow-[inset_0_0_0_1px_rgb(138_75_0/0.12),0_4px_12px_-6px_rgb(138_75_0/0.3)]">
          <Icon d="M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" size={18} width={2.2} />
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{waiting.length === 1 ? "1 trip isn't confirmed yet" : `${waiting.length} trips aren't confirmed yet`}</span>
            <span>{waiting.map((b) => `${b.serviceName ?? routeLabel(b)} on ${format(parseISO(b.travelDate!), "d MMM")} is ${seats(b)}.`).join(" ")}</span>
          </span>
        </div>
      )}
      {!!rest.length && (
        <section className="flex flex-col gap-1.5">
          <h2 className="px-1 pb-0.5 text-[13px] font-semibold text-secondary">Coming up</h2>
          {rest.slice(0, 5).map((b) => {
            const tb = tone(b, today);
            const label = seats(b);
            return (
              <button
                key={b.id}
                onClick={() => onOpen(b.id)}
                className="card flex items-center gap-3 px-3 py-2.5 text-left transition-[translate,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-raised hover:filter-none!"
              >
                <span className="flex w-10 shrink-0 flex-col items-center">
                  <span className="text-[11px] font-semibold text-secondary uppercase">{format(parseISO(b.travelDate!), "EEE")}</span>
                  <span className="text-lg font-bold">{format(parseISO(b.travelDate!), "d")}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14.5px] font-semibold">{routeLabel(b)}</span>
                  <span className="truncate text-[13px] text-secondary tabular-nums">{[b.departureTime, b.serviceNumber, b.travelClass].filter(Boolean).join(" · ")}</span>
                </span>
                {label && (
                  <span className={`${chipClass} font-semibold`} style={{ background: tb.bg, color: tb.fg }}>
                    {label}
                  </span>
                )}
              </button>
            );
          })}
        </section>
      )}
    </aside>
  );
}

const navButton = "flex size-[34px] items-center justify-center rounded-sm bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.08)]";
const HOUR = 40;
const columnsOf = { Day: 1, "3 Days": 3, Week: 7 } as const;

/** "13 – 19 December 2026", "29 Nov – 5 Dec 2026", or one day as "13 December 2026". */
function rangeTitle(days: string[]) {
  const first = parseISO(days[0]);
  const last = parseISO(days.at(-1)!);
  if (days.length === 1) return format(first, "d MMMM yyyy");
  if (first.getFullYear() !== last.getFullYear()) return `${format(first, "d MMM yyyy")} – ${format(last, "d MMM yyyy")}`;
  if (first.getMonth() !== last.getMonth()) return `${format(first, "d MMM")} – ${format(last, "d MMM yyyy")}`;
  return `${format(first, "d")} – ${format(last, "d MMMM yyyy")}`;
}

/** Day, 3 Days and Week: fixed columns of days over the hours, from 06:00 or the earliest trip. */
function TimeGrid({ days, byDay, arrivals, today, onOpen }: {
  days: string[];
  byDay: Map<string, LocalBooking[]>;
  arrivals: Map<string, LocalBooking[]>;
  today: string;
  onOpen: (id: string) => void;
}) {
  const now = useNow();
  const times = days.flatMap((day) => [...(byDay.get(day) ?? []).map((b) => hours(b.departureTime) ?? 0), ...(arrivals.get(day) ?? []).map((b) => hours(b.arrivalTime)! - 2)]);
  const start = Math.max(0, Math.min(6, ...times.map(Math.floor)));
  const top = (h: number) => (h - start) * HOUR;
  const nowIst = new TZDate(now, "Asia/Kolkata");
  const nowHour = nowIst.getHours() + nowIst.getMinutes() / 60;
  const grid = { gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))` };

  const block = (b: LocalBooking, key: string, from: number, to: number, when: string, sub: string, left = 0, width = 100) => {
    const t = tone(b, today);
    return (
      <button
        key={key}
        onClick={() => onOpen(b.id)}
        style={{
          top: top(from),
          height: Math.max(62, top(to) - top(from) - 2),
          left: `calc(${left}% + 4px)`,
          width: `calc(${width}% - 8px)`,
          background: t.bg,
          color: t.fg,
          boxShadow: `inset 3px 0 0 ${t.dot}`,
        }}
        className="absolute flex flex-col gap-0.5 overflow-hidden rounded-lg py-1.5 pr-2 pl-[11px] text-left"
      >
        <span className="text-xs font-extrabold tabular-nums">{when}</span>
        <span className="text-[13px] font-bold text-label">{routeLabel(b)}</span>
        <span className="text-xs">{sub}</span>
      </button>
    );
  };

  return (
    <div className="card mx-6 mb-5 flex min-h-0 flex-1 flex-col overflow-hidden">
      <div style={grid} className="grid border-b border-separator">
        <span />
        {days.map((day) => {
          const isToday = day === today;
          return (
            <div key={day} className={`flex items-baseline gap-1.5 border-l border-separator p-2.5 ${isToday ? "text-today" : ""}`}>
              <span className={`text-xs font-bold uppercase ${isToday ? "" : "text-secondary"}`}>{format(parseISO(day), "EEE")}</span>
              <span className="text-xl font-extrabold">{format(parseISO(day), "d")}</span>
            </div>
          );
        })}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pt-2.5">
        <div style={grid} className="grid">
          <div>
            {Array.from({ length: 24 - start }, (_, i) => (
              <div key={i} style={{ height: HOUR }} className="relative">
                <span className="absolute -top-2 right-2 text-[11px] text-secondary tabular-nums">{String(start + i).padStart(2, "0")}:00</span>
              </div>
            ))}
          </div>
          {days.map((day) => (
            <div key={day} className="relative border-l border-separator">
              {Array.from({ length: 24 - start }, (_, i) => (
                <div key={i} style={{ height: HOUR }} className="border-t border-[#f0f0f3]" />
              ))}
              {lanes(byDay.get(day) ?? []).map(({ b, start: from, end, left, width }) =>
                block(
                  b,
                  b.id,
                  Math.max(from, start),
                  end,
                  b.departureTime && b.arrivalTime ? `${b.departureTime} – ${b.arrivalTime}` : (b.departureTime ?? "No time"),
                  [b.serviceNumber, isConfirmed(b) || b.travelDate! < today ? b.travelClass : statusWord(b)].filter(Boolean).join(" · "),
                  left,
                  width,
                ),
              )}
              {(arrivals.get(day) ?? []).map((b) => block(b, `${b.id}-arrives`, start, hours(b.arrivalTime)!, `until ${b.arrivalTime}`, `Arrives ${placeName(b.destination)}`))}
              {day === today && nowHour >= start && <span style={{ top: top(nowHour) }} className="absolute inset-x-0 h-0.5 bg-today" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The calendar on wide screens: a month grid of named trips, and the next trip beside it. A click opens a trip. */
export function DesktopCalendar({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: (date?: string) => void }) {
  const { bookings, today, byDay, months } = useCalendarDays();
  const [view, setView] = useState<View>("Month");
  const [month, setMonth] = useState(() => startOfMonth(parseISO(today)));
  const [todaySignal, setTodaySignal] = useState(0);
  const [from, setFrom] = useState(today);

  /** Trips that arrive on a later day show there too. */
  const arrivals = useMemo(() => {
    const map = new Map<string, LocalBooking[]>();
    for (const b of bookings ?? [])
      if (b.travelDate && b.arrivalDayOffset && b.arrivalTime) {
        const day = plusDays(b.travelDate, b.arrivalDayOffset);
        map.set(day, [...(map.get(day) ?? []), b]);
      }
    return map;
  }, [bookings]);

  const first = startOfWeek(month);
  const days = Array.from({ length: 42 }, (_, i) => format(addDays(first, i), ISO));
  const columns = view === "Day" || view === "3 Days" || view === "Week" ? columnsOf[view] : 0;
  /** The time views show the week of `from`, or `from` and the days after it. */
  const firstShown = columns === 7 ? startOfWeek(parseISO(from)) : parseISO(from);
  const shown = Array.from({ length: columns }, (_, i) => format(addDays(firstShown, i), ISO));
  const step = (by: number) => (columns ? setFrom(plusDays(from, by * columns)) : setMonth(addMonths(month, by)));
  const goToday = () => {
    setMonth(startOfMonth(parseISO(today)));
    setFrom(today);
    setTodaySignal(todaySignal + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2.5 px-6 pt-[18px] pb-3.5">
        <h1 className="mr-2 text-[26px] font-bold tracking-tight">{columns ? rangeTitle(shown) : format(view === "Month" ? month : parseISO(today), "MMMM yyyy")}</h1>
        {view !== "Year" && (
          <>
            <button onClick={() => step(-1)} aria-label="Previous" className={navButton}>
              <Icon d={paths.back} size={16} width={2.4} />
            </button>
            <button onClick={() => step(1)} aria-label="Next" className={navButton}>
              <Icon d={paths.chevron} size={16} width={2.4} />
            </button>
          </>
        )}
        <button onClick={goToday} className={`${navButton} w-auto px-3.5 text-sm font-semibold text-link`}>
          Today
        </button>
        <span className="flex-1" />
        <div role="group" aria-label="Calendar view" className="flex rounded-xl bg-[#e3e3e8] p-[3px] inset-shadow-well">
          {VIEWS.map((v) => (
            <button
              key={v}
              onClick={() => {
                setView(v);
                setFrom(today);
              }}
              aria-pressed={v === view}
              className={`h-[30px] rounded-[9px] px-3 text-[13.5px] ${v === view ? "bg-white font-semibold shadow-tab" : "font-medium"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </header>

      <motion.div
        key={`${view}:${columns ? shown[0] : format(month, "yyyy-MM")}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="flex min-h-0 flex-1 flex-col"
      >
      {view === "Month" && (
        <div className="flex min-h-0 flex-1 gap-5 px-6 pb-5">
          <section aria-label="Month" className="card flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[#ededf0]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <span key={d} className="px-3 pt-2.5 pb-2 text-xs font-semibold text-secondary">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
              {days.map((day, i) => {
                const inMonth = day.slice(0, 7) === format(month, "yyyy-MM");
                const trips = [...(byDay.get(day) ?? []).map((b) => ({ b, arriving: false })), ...(arrivals.get(day) ?? []).map((b) => ({ b, arriving: true }))].sort(
                  (x, y) => (x.arriving ? x.b.arrivalTime! : x.b.departureTime ?? "").localeCompare(y.arriving ? y.b.arrivalTime! : y.b.departureTime ?? ""),
                );
                const fits = trips.length > 2 ? trips.slice(0, 1) : trips;
                const isToday = day === today;
                const past = day < today;
                return (
                  <div
                    key={day}
                    onDoubleClick={() => !past && onAdd(day)}
                    className={`flex min-h-0 min-w-0 flex-col gap-[3px] overflow-hidden px-1.5 pt-1 pb-1 ${i % 7 < 6 ? "border-r" : ""} ${i < 35 ? "border-b" : ""} border-[#f0f0f3] ${isToday ? "bg-[#fff7f7]" : past && inMonth ? "bg-[#f7f7f9]" : ""}`}
                  >
                    <button
                      aria-label={format(parseISO(day), "EEEE d MMMM yyyy")}
                      onClick={() => {
                        setView("Day");
                        setFrom(day);
                      }}
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[13.5px] tabular-nums ${isToday ? "bg-today font-bold text-white" : !inMonth ? "text-[#c7c7cc]" : past ? "font-medium text-[#8e8e93]" : "font-medium"}`}
                    >
                      {format(parseISO(day), "d")}
                    </button>
                    {fits.map(({ b, arriving }) => {
                      const t = tone(b, today);
                      return (
                        <button
                          key={`${b.id}${arriving}`}
                          onClick={() => onOpen(b.id)}
                          title={`${arriving ? `Arrives ${placeName(b.destination)}` : `Departs ${placeName(b.boardingAt ?? b.origin)}`} · ${routeLabel(b)}`}
                          style={{ background: arriving ? "transparent" : t.bg, color: t.fg }}
                          className={`flex w-full flex-col rounded-lg px-1.5 py-0.5 leading-[15px] text-left transition-[filter,translate] duration-150 hover:-translate-y-px ${arriving ? "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)]" : "shadow-chip"}`}
                        >
                          <span className="flex items-center gap-[5px]">
                            <span className="size-[7px] shrink-0 rounded-full border-[1.5px]" style={{ borderColor: t.dot, background: arriving ? "white" : t.dot }} />
                            <span className="text-[12.5px] font-semibold tabular-nums">{arriving ? b.arrivalTime : (b.departureTime ?? "—")}</span>
                          </span>
                          <span className="truncate text-[11.5px]">{arriving ? `Arrive ${b.destination?.code ?? placeName(b.destination)}` : codes(b)}</span>
                        </button>
                      );
                    })}
                    {trips.length > fits.length && (
                      <button
                        onClick={() => {
                          setView("Day");
                          setFrom(day);
                        }}
                        className="px-1.5 text-left text-xs font-semibold text-link"
                      >
                        +{trips.length - fits.length} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-[#ededf0] px-3.5 py-2 text-xs text-secondary">
              <span className="flex items-center gap-1.5">
                <span className="size-[7px] rounded-full bg-brand" />
                Departs
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-[7px] rounded-full border-[1.5px] border-brand" />
                Arrives
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-brand-soft" />
                Confirmed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-attention-soft" />
                Waitlist or RAC
              </span>
              <span className="flex-1" />
              <span>Double-click a day to add a ticket for it</span>
            </div>
          </section>
          <Upcoming bookings={bookings ?? []} today={today} onOpen={onOpen} onAdd={() => onAdd()} />
        </div>
      )}
      {!!columns && <TimeGrid days={shown} byDay={byDay} arrivals={arrivals} today={today} onOpen={onOpen} />}
      {view === "Year" && (
          <YearView
            byDay={byDay}
            months={months}
            today={today}
            todaySignal={todaySignal}
            onAway={() => {}}
            onPickMonth={(key) => {
              setMonth(parseISO(`${key}-01`));
              setView("Month");
            }}
          />
      )}
      </motion.div>
    </div>
  );
}
