"use client";

import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { LocalBooking } from "@/lib/client/db";
import { duration, isConfirmed, statusWord, personName, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { useHasFile, useNow } from "@/lib/client/hooks";
import { openPdf } from "@/lib/client/platform";
import { plusDays } from "@/lib/dates";
import { VIEWS, type View, tone, useCalendarDays } from "./calendar";
import { hours, lanes, YearView } from "./calendar-views";
import { Icon, paths } from "./ui";

const ISO = "yyyy-MM-dd";

const seatOf = (t: NonNullable<LocalBooking["travellers"]>[number]) => seatLabel(t.currentStatus ?? t.bookingStatus).replace("CNF · ", "");
const arrivalDay = (b: LocalBooking) => (b.travelDate && b.arrivalDayOffset ? format(parseISO(plusDays(b.travelDate, b.arrivalDayOffset)), " EEE") : "");

async function openTicket(b: LocalBooking) {
  if (b.document && !(await openPdf(b.id, b.document.sha256))) toast("The PDF is not on this device. Connect to the internet to open it.");
}

/** The whole trip: times, stations, every passenger, and buttons for the PDF and the ticket page. */
function TripCard({ b, today, onOpen }: { b: LocalBooking; today: string; onOpen: (id: string) => void }) {
  const t = tone(b, today);
  return (
    <div className="card flex flex-col gap-4 p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: t.bg, color: t.fg }}>
          <Icon d={paths.train} size={22} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[17px] font-bold">{routeLabel(b)}</span>
          <span className="text-sm text-secondary">{[b.serviceNumber, b.travelClass, statusWord(b)].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      {(b.departureTime || b.arrivalTime) && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[26px] font-extrabold tracking-tight tabular-nums">{b.departureTime ?? "—"}</span>
            <span className="truncate text-[13px] text-secondary">{placeName(b.boardingAt ?? b.origin)}</span>
          </div>
          {duration(b) ? <span className="rounded-[10px] bg-grouped px-2 py-0.5 text-xs text-secondary">{duration(b)}</span> : <span />}
          <div className="flex min-w-0 flex-col gap-0.5 text-right">
            <span className="text-[26px] font-extrabold tracking-tight tabular-nums">{b.arrivalTime ?? "—"}</span>
            <span className="truncate text-[13px] text-secondary">
              {placeName(b.destination)}
              {arrivalDay(b) && ` ·${arrivalDay(b)}`}
            </span>
          </div>
        </div>
      )}
      {!!b.travellers?.length && (
        <div className="flex flex-col gap-2 text-sm">
          {b.travellers.map((p, i) => (
            <div key={i} className="flex justify-between gap-3">
              <span className="truncate">{personName(p.name) || `Passenger ${i + 1}`}</span>
              <span className={p.currentStatus?.status && p.currentStatus.status !== "CNF" ? "text-attention-text" : "text-secondary"}>{seatOf(p)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        {b.document && (
          <button
            onClick={() => openTicket(b)}
            className="h-[42px] flex-1 rounded-xl bg-link text-[15px] font-bold text-white shadow-[0_4px_0_var(--color-link-edge)] transition-[translate,box-shadow] duration-75 active:translate-y-1 active:shadow-none"
          >
            Open ticket
          </button>
        )}
        <button onClick={() => onOpen(b.id)} className="h-[42px] flex-1 rounded-xl bg-grouped text-[15px] font-semibold">
          Details
        </button>
      </div>
    </div>
  );
}

/** One line of a busy day: click it to see the whole trip, or Open to go to the ticket. */
function ShortCard({ b, today, onExpand, onOpen }: { b: LocalBooking; today: string; onExpand: () => void; onOpen: (id: string) => void }) {
  const t = tone(b, today);
  const people = b.travellers ?? [];
  const waiting = !isConfirmed(b);
  return (
    <div className="card flex flex-col gap-2 px-4 py-3.5">
      <button onClick={onExpand} aria-label={`Show ${routeLabel(b)}`} className="grid grid-cols-[64px_1fr] gap-3 text-left hover:filter-none!">
        <span className="flex flex-col gap-0.5 border-r-[3px] pr-2.5" style={{ borderColor: t.dot }}>
          <span className="text-lg font-extrabold tabular-nums">{b.departureTime ?? "—"}</span>
          <span className="text-[13px] text-secondary tabular-nums">
            {b.arrivalTime}
            {arrivalDay(b)}
          </span>
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-base font-bold">{routeLabel(b)}</span>
          <span className={`text-[13px] ${waiting ? "text-attention-text" : "text-secondary"}`}>{[b.serviceNumber, b.travelClass, statusWord(b)].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      <div className="flex items-center gap-2 pl-[76px]">
        {people[0] && (
          <span className="rounded-lg px-2 py-0.5 text-[13px] font-bold" style={{ background: t.bg, color: t.fg }}>
            {seatOf(people[0])}
          </span>
        )}
        {people.length > 1 && <span className="text-[13px] text-secondary">+{people.length - 1} more</span>}
        <span className="flex-1" />
        <button onClick={() => onOpen(b.id)} className="text-sm font-bold text-link">
          Open
        </button>
      </div>
    </div>
  );
}

/** The picked day: its trips, with `focus` (else the first) shown in full. */
function DayPanel({ day, items, focus, upcoming, today, onOpen, onAdd }: {
  day: string;
  items: LocalBooking[];
  focus: string | null;
  upcoming: LocalBooking[];
  today: string;
  onOpen: (id: string) => void;
  onAdd: (date?: string) => void;
}) {
  const [expanded, setExpanded] = useState(() => Math.max(0, items.findIndex((b) => b.id === focus)));
  const relative = day === today ? "Today" : day === plusDays(today, 1) ? "Tomorrow" : day === plusDays(today, -1) ? "Yesterday" : null;
  const label = [relative, items.length ? `${items.length} trip${items.length > 1 ? "s" : ""}` : "No trips"].filter(Boolean).join(" · ");
  const only = items.length === 1 ? items[0] : null;
  const offline = useHasFile(only?.document?.sha256);
  return (
    <motion.section
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      aria-label={format(parseISO(day), "EEEE d MMMM")}
      className="flex w-[300px] shrink-0 flex-col gap-3.5 overflow-y-auto pb-1 xl:w-[340px]"
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[22px] font-extrabold">{format(parseISO(day), "EEEE, d MMMM")}</h2>
        <span className="text-[15px] text-secondary">{label}</span>
      </div>
      {items.map((b, i) => (
        <motion.div key={b.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.04 * i, ease: "easeOut" }}>
          {items.length === 1 || i === expanded ? (
            <TripCard b={b} today={today} onOpen={onOpen} />
          ) : (
            <ShortCard b={b} today={today} onExpand={() => setExpanded(i)} onOpen={onOpen} />
          )}
        </motion.div>
      ))}
      {only?.reference && (
        <span className="px-1 text-[13px] text-secondary">
          PNR {pnrLabel(only.reference)}
          {offline && " · Works offline"}
        </span>
      )}
      {!items.length && (
        <div className="card flex flex-col gap-3 p-5">
          <span className="text-[15px] text-secondary">No tickets this day</span>
          {day >= today && (
            <button onClick={() => onAdd(day)} className="h-[42px] rounded-xl bg-grouped text-[15px] font-semibold text-link">
              Add ticket for {format(parseISO(day), "d MMM")}
            </button>
          )}
        </div>
      )}
      {!!upcoming.length && (
        <div className="mt-2 flex flex-col gap-2">
          <h3 className="text-[15px] font-bold text-secondary">Coming up</h3>
          {upcoming.map((b) => (
            <button key={b.id} onClick={() => onOpen(b.id)} className="card flex items-center gap-3 px-3 py-2.5 text-left">
              <span className="flex w-10 flex-col items-center">
                <span className="text-[11px] font-bold text-secondary uppercase">{format(parseISO(b.travelDate!), "EEE")}</span>
                <span className="text-lg font-extrabold">{format(parseISO(b.travelDate!), "d")}</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold">{routeLabel(b)}</span>
                <span className={`text-[13px] ${isConfirmed(b) ? "text-secondary" : "text-attention-text"}`}>
                  {[!isConfirmed(b) && statusWord(b), b.serviceNumber, b.departureTime].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </motion.section>
  );
}

const navButton = "flex size-9 items-center justify-center rounded-full bg-white";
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
    <div className="card mx-7 mb-6 flex min-h-0 flex-1 flex-col overflow-hidden">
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

/** The calendar on wide screens: a month grid with trips in the days and the picked day beside it. */
export function DesktopCalendar({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: (date?: string) => void }) {
  const { bookings, today, byDay, months } = useCalendarDays();
  const [view, setView] = useState<View>("Month");
  const [month, setMonth] = useState(() => startOfMonth(parseISO(today)));
  const [selected, setSelected] = useState(today);
  const [todaySignal, setTodaySignal] = useState(0);
  const [from, setFrom] = useState(today);
  /** The trip clicked in the grid, shown in full in the day panel. */
  const [focus, setFocus] = useState<string | null>(null);
  const pick = (day: string, id: string | null = null) => {
    setSelected(day);
    setFocus(id);
  };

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
  const items = byDay.get(selected) ?? [];
  const upcoming = (bookings ?? []).filter((b) => b.travelDate && b.travelDate > selected && b.travelDate >= today).slice(0, 2);
  const columns = view === "Day" || view === "3 Days" || view === "Week" ? columnsOf[view] : 0;
  /** The time views show the week of `from`, or `from` and the days after it. */
  const firstShown = columns === 7 ? startOfWeek(parseISO(from)) : parseISO(from);
  const shown = Array.from({ length: columns }, (_, i) => format(addDays(firstShown, i), ISO));
  const step = (by: number) => (columns ? setFrom(plusDays(from, by * columns)) : setMonth(addMonths(month, by)));
  const goToday = () => {
    setMonth(startOfMonth(parseISO(today)));
    pick(today);
    setFrom(today);
    setTodaySignal(todaySignal + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 px-7 pt-5 pb-4">
        <h1 className="text-[28px] font-extrabold tracking-[-0.02em]">{columns ? rangeTitle(shown) : format(view === "Month" ? month : parseISO(today), "MMMM yyyy")}</h1>
        {view !== "Year" && (
          <div className="ml-2 flex gap-1">
            <button onClick={() => step(-1)} aria-label="Previous" className={navButton}>
              <Icon d={paths.back} size={18} width={2.4} />
            </button>
            <button onClick={() => step(1)} aria-label="Next" className={navButton}>
              <Icon d={paths.chevron} size={18} width={2.4} />
            </button>
          </div>
        )}
        <button onClick={goToday} className="h-9 rounded-full bg-white px-3.5 text-[15px] font-semibold text-link">
          Today
        </button>
        <span className="flex-1" />
        <div role="group" aria-label="Calendar view" className="flex gap-0.5 rounded-[11px] bg-[#e6e6eb] p-[3px]">
          {VIEWS.map((v) => (
            <button
              key={v}
              onClick={() => {
                setView(v);
                setFrom(selected);
              }}
              aria-pressed={v === view}
              className={`h-8 rounded-lg px-3.5 text-sm ${v === view ? "bg-white font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "font-medium"}`}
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
        <div className="flex min-h-0 flex-1 gap-6 px-7 pb-6">
          <div className="card flex min-w-0 flex-1 flex-col overflow-hidden p-2">
            <div className="grid grid-cols-7">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <span key={d} className="px-3 pt-1.5 pb-2 text-[13px] font-semibold text-secondary">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-1">
              {days.map((day) => {
                const inMonth = day.slice(0, 7) === format(month, "yyyy-MM");
                const trips = [...(byDay.get(day) ?? []).map((b) => ({ b, arriving: false })), ...(arrivals.get(day) ?? []).map((b) => ({ b, arriving: true }))].sort(
                  (x, y) => (x.arriving ? x.b.arrivalTime! : x.b.departureTime ?? "").localeCompare(y.arriving ? y.b.arrivalTime! : y.b.departureTime ?? ""),
                );
                const shown = trips.length > 3 ? trips.slice(0, 2) : trips;
                const isToday = day === today;
                const isSelected = day === selected;
                return (
                  <div
                    key={day}
                    onClick={() => pick(day)}
                    className={`@container flex min-h-0 min-w-0 cursor-pointer flex-col gap-1 overflow-hidden rounded-xl p-1 xl:p-1.5 transition-colors duration-200 ${isSelected ? "bg-[#eef4fd]" : "hover:bg-grouped"}`}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        pick(day);
                      }}
                      aria-label={`${format(parseISO(day), "EEEE d MMMM yyyy")}${trips.length ? `, ${trips.length} trip${trips.length > 1 ? "s" : ""}` : ""}`}
                      aria-pressed={isSelected}
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full text-[17px] tabular-nums transition-colors duration-200 hover:filter-none! ${
                        isToday ? "bg-today font-bold text-white" : isSelected ? "bg-label font-bold text-white" : !inMonth ? "text-[#c7c7cc]" : trips.length ? "font-bold" : ""
                      }`}
                    >
                      {format(parseISO(day), "d")}
                    </button>
                    {shown.map(({ b, arriving }) => {
                      const t = tone(b, today);
                      return (
                        <button
                          key={`${b.id}${arriving}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            pick(arriving ? b.travelDate! : day, b.id);
                          }}
                          title={arriving ? `Arrives ${placeName(b.destination)}` : routeLabel(b)}
                          style={{ background: arriving ? "transparent" : t.bg, color: t.fg }}
                          className={`flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-left text-[13px] @[90px]:px-2 transition-[filter,box-shadow] duration-150 ${focus === b.id && !arriving && day === selected ? "shadow-[inset_0_0_0_1.5px_currentColor]" : ""}`}
                        >
                          <span className={`hidden size-1.5 shrink-0 rounded-full @[90px]:block ${arriving ? "ring-[1.5px] ring-current" : ""}`} style={{ background: arriving ? "transparent" : t.dot }} />
                          <span className="font-semibold tabular-nums">{arriving ? b.arrivalTime : b.departureTime}</span>
                          <span className="hidden truncate @[150px]:inline">{arriving ? `Arrives ${placeName(b.destination)}` : routeLabel(b)}</span>
                        </button>
                      );
                    })}
                    {trips.length > shown.length && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          pick(day);
                        }}
                        className="px-2 text-left text-[13px] font-semibold text-link"
                      >
                        +{trips.length - shown.length} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <DayPanel key={`${selected}:${focus}`} day={selected} items={items} focus={focus} upcoming={upcoming} today={today} onOpen={onOpen} onAdd={onAdd} />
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
