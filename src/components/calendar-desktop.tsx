"use client";

import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { LocalBooking } from "@/lib/client/db";
import { duration, isConfirmed, personName, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { openPdf } from "@/lib/client/platform";
import { plusDays } from "@/lib/dates";
import { VIEWS, type View, tone, useCalendarDays } from "./calendar";
import { DaysView, YearView } from "./calendar-views";
import { Icon, paths } from "./ui";

const ISO = "yyyy-MM-dd";

/** "CNF", "RAC", "WL": the first status that is not confirmed, else CNF. */
const statusOf = (b: LocalBooking) =>
  isConfirmed(b) ? "CNF" : ((b.travellers ?? []).find((t) => t.currentStatus?.status && t.currentStatus.status !== "CNF")?.currentStatus?.status ?? "");

const seatOf = (t: NonNullable<LocalBooking["travellers"]>[number]) => seatLabel(t.currentStatus ?? t.bookingStatus).replace("CNF · ", "");
const arrivalDay = (b: LocalBooking) => (b.travelDate && b.arrivalDayOffset ? format(parseISO(plusDays(b.travelDate, b.arrivalDayOffset)), " EEE") : "");

async function openTicket(b: LocalBooking) {
  if (b.document && !(await openPdf(b.id, b.document.sha256))) toast("The PDF is not on this device. Connect to the internet to open it.");
}

/** The whole trip: times, stations, every passenger, and buttons for the PDF and the ticket page. */
function TripCard({ b, today, onOpen }: { b: LocalBooking; today: string; onOpen: (id: string) => void }) {
  const t = tone(b, today);
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-separator bg-white p-[18px]">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: t.bg, color: t.fg }}>
          <Icon d={paths.train} size={22} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[17px] font-bold">{routeLabel(b)}</span>
          <span className="text-sm text-secondary">{[b.serviceNumber, b.travelClass, statusOf(b)].filter(Boolean).join(" · ")}</span>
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
    <div className="flex flex-col gap-2 rounded-[14px] border border-separator bg-white px-4 py-3">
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
          <span className={`text-[13px] ${waiting ? "text-attention-text" : "text-secondary"}`}>{[b.serviceNumber, b.travelClass, statusOf(b)].filter(Boolean).join(" · ")}</span>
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

function DayPanel({ day, items, upcoming, today, onOpen, onAdd }: {
  day: string;
  items: LocalBooking[];
  upcoming: LocalBooking[];
  today: string;
  onOpen: (id: string) => void;
  onAdd: (date?: string) => void;
}) {
  const [expanded, setExpanded] = useState(0);
  const label = items.length > 1 ? `${items.length} trips` : day === today ? "Today" : day === plusDays(today, 1) ? "Tomorrow" : day === plusDays(today, -1) ? "Yesterday" : format(parseISO(day), "yyyy");
  const only = items.length === 1 ? items[0] : null;
  return (
    <section aria-label={format(parseISO(day), "EEEE d MMMM")} className="flex w-[340px] shrink-0 flex-col gap-3.5 overflow-y-auto pb-1">
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-bold tracking-wide text-secondary uppercase">{label}</span>
        <h2 className="text-[22px] font-extrabold">{format(parseISO(day), "EEEE, d MMMM")}</h2>
      </div>
      {items.map((b, i) =>
        items.length === 1 || i === expanded ? (
          <TripCard key={b.id} b={b} today={today} onOpen={onOpen} />
        ) : (
          <ShortCard key={b.id} b={b} today={today} onExpand={() => setExpanded(i)} onOpen={onOpen} />
        ),
      )}
      {only?.reference && <span className="px-1 text-[13px] text-secondary">PNR {pnrLabel(only.reference)}</span>}
      {!items.length && (
        <div className="flex flex-col gap-3 rounded-2xl border border-separator bg-white p-[18px]">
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
            <button key={b.id} onClick={() => onOpen(b.id)} className="flex items-center gap-3 rounded-xl border border-separator bg-white px-3 py-2.5 text-left">
              <span className="flex w-10 flex-col items-center">
                <span className="text-[11px] font-bold text-secondary uppercase">{format(parseISO(b.travelDate!), "EEE")}</span>
                <span className="text-lg font-extrabold">{format(parseISO(b.travelDate!), "d")}</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold">{routeLabel(b)}</span>
                <span className={`text-[13px] ${isConfirmed(b) ? "text-secondary" : "text-attention-text"}`}>
                  {[!isConfirmed(b) && "Waiting", b.serviceNumber, b.departureTime].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const navButton = "flex size-9 items-center justify-center rounded-full bg-white";

/** The calendar on wide screens: a month grid with trips in the days and the picked day beside it. */
export function DesktopCalendar({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: (date?: string) => void }) {
  const { bookings, today, byDay, months } = useCalendarDays();
  const [view, setView] = useState<View>("Month");
  const [month, setMonth] = useState(() => startOfMonth(parseISO(today)));
  const [selected, setSelected] = useState(today);
  const [todaySignal, setTodaySignal] = useState(0);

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
  const upcoming = (bookings ?? []).filter((b) => b.travelDate && b.travelDate > selected && b.travelDate >= today).slice(0, 3);
  const goToday = () => {
    setMonth(startOfMonth(parseISO(today)));
    setSelected(today);
    setTodaySignal(todaySignal + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 px-7 pt-5 pb-4">
        <h1 className="text-[28px] font-extrabold tracking-tight">{format(view === "Month" ? month : parseISO(today), "MMMM yyyy")}</h1>
        {view === "Month" && (
          <div className="ml-2 flex gap-1">
            <button onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month" className={navButton}>
              <Icon d={paths.back} size={18} width={2.4} />
            </button>
            <button onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month" className={navButton}>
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
              onClick={() => setView(v)}
              aria-pressed={v === view}
              className={`h-8 rounded-lg px-3.5 text-sm ${v === view ? "bg-white font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "font-medium"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </header>

      {view === "Month" && (
        <div className="flex min-h-0 flex-1 gap-6 px-7 pb-6">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-separator bg-white">
            <div className="grid grid-cols-7 border-b border-separator">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <span key={d} className="px-2.5 py-2 text-xs font-bold tracking-wide text-secondary uppercase">
                  {d}
                </span>
              ))}
            </div>
            <div className="-mr-px -mb-px grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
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
                    onClick={() => setSelected(day)}
                    className={`flex min-h-0 min-w-0 flex-col gap-1 overflow-hidden border-r border-b border-separator p-1.5 ${isSelected ? "bg-[#f4f8fe]" : inMonth ? "bg-white hover:bg-[#fafafc]" : "bg-[#fafafb]"}`}
                  >
                    <button
                      onClick={() => setSelected(day)}
                      aria-label={`${format(parseISO(day), "EEEE d MMMM yyyy")}${trips.length ? `, ${trips.length} trip${trips.length > 1 ? "s" : ""}` : ""}`}
                      aria-pressed={isSelected}
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm ${
                        isToday ? "bg-today font-extrabold text-white" : isSelected ? "bg-label font-extrabold text-white" : trips.length ? "font-extrabold" : inMonth ? "font-medium" : "text-[#aeaeb2]"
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
                            onOpen(b.id);
                          }}
                          style={{ background: arriving ? "#f1faf4" : t.bg, color: t.fg }}
                          className="truncate rounded-md px-2 py-1 text-left text-xs font-semibold"
                        >
                          <span className="font-extrabold tabular-nums">{arriving ? b.arrivalTime : b.departureTime}</span>{" "}
                          {arriving ? `Arrives ${placeName(b.destination)}` : routeLabel(b)}
                        </button>
                      );
                    })}
                    {trips.length > shown.length && (
                      <button onClick={() => setSelected(day)} className="px-2 text-left text-xs font-bold text-link">
                        +{trips.length - shown.length} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <DayPanel key={selected} day={selected} items={items} upcoming={upcoming} today={today} onOpen={onOpen} onAdd={onAdd} />
        </div>
      )}
      {(view === "Day" || view === "3 Days" || view === "Week") && (
        <div className="mx-7 mb-6 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-separator bg-white">
          <DaysView
            key={view}
            columns={view === "Day" ? 1 : view === "3 Days" ? 3 : 7}
            byDay={byDay}
            months={months}
            today={today}
            todaySignal={todaySignal}
            onAway={() => {}}
            onOpen={onOpen}
          />
        </div>
      )}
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
    </div>
  );
}
