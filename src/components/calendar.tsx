"use client";

import { addMonths, format, getDay, getDaysInMonth, parseISO, startOfMonth } from "date-fns";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LocalBooking } from "@/lib/client/db";
import { dayLabel, isConfirmed, routeLabel } from "@/lib/client/format";
import { useBookings } from "@/lib/client/hooks";
import { plusDays, todayInIndia } from "@/lib/dates";
import { DaysView, WeekView, YearView } from "./calendar-views";
import { BigButton, Icon, SyncPill, paths } from "./ui";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
export const VIEWS = ["Day", "3 Days", "Week", "Month", "Year"] as const;
export type View = (typeof VIEWS)[number];

/** Green upcoming, orange waiting (RAC or waitlist), grey past. */
export function tone(booking: LocalBooking, today: string) {
  if (booking.travelDate && booking.travelDate < today) return { dot: "#aeaeb2", bg: "#e5e5ea", fg: "#3a3a3c" };
  if (!isConfirmed(booking))
    return {
      dot: "var(--color-attention)",
      bg: "var(--color-attention-soft)",
      fg: "var(--color-attention-text)",
    };
  return {
    dot: "var(--color-brand)",
    bg: "var(--color-brand-soft)",
    fg: "var(--color-brand-text)",
  };
}

export function TicketRow({ booking, today, onOpen }: { booking: LocalBooking; today: string; onOpen: () => void }) {
  const t = tone(booking, today);
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3.5 rounded-[14px] bg-white px-4 py-3.5 text-left">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: t.bg }}>
        <Icon d={paths.train} size={22} stroke={t.fg} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[17px] font-semibold">{routeLabel(booking)}</span>
        <span className="text-[15px] text-secondary tabular-nums">
          {[booking.serviceNumber, booking.departureTime].filter(Boolean).join(" · ") || "No details yet"}
        </span>
      </span>
      <Icon d={paths.chevron} size={16} stroke="#c4c4c7" width={2.4} />
    </button>
  );
}

/** Tickets by travel date, and the months the calendar covers: from the first trip (or 3 months back) to a year past the last. */
export function useCalendarDays() {
  const bookings = useBookings();
  const today = todayInIndia();

  const byDay = useMemo(() => {
    const map = new Map<string, LocalBooking[]>();
    for (const b of bookings ?? []) if (b.travelDate) map.set(b.travelDate, [...(map.get(b.travelDate) ?? []), b]);
    return map;
  }, [bookings]);

  const months = useMemo(() => {
    const dates = [...byDay.keys()].sort();
    const first = startOfMonth(parseISO(dates[0] && dates[0] < today ? dates[0] : plusDays(today, -90)));
    const lastDate = dates.at(-1) && dates.at(-1)! > today ? dates.at(-1)! : today;
    const last = addMonths(startOfMonth(parseISO(lastDate)), 12);
    const list: Date[] = [];
    for (let m = first; m <= last; m = addMonths(m, 1)) list.push(m);
    return list;
  }, [byDay, today]);
  return { bookings, today, byDay, months };
}

export function Calendar({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: (date?: string) => void }) {
  const { bookings, today, byDay, months } = useCalendarDays();
  const [selected, setSelected] = useState<string | null>(null);
  const [range, setRange] = useState(7);
  const [scrolledAway, setScrolledAway] = useState(false);
  const [view, setView] = useState<View>("Month");
  /** The month to show when the Month view opens, from a tap in the Year view. */
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [todaySignal, setTodaySignal] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  /** The day panel's offset while a finger pulls it down from its list. */
  const pull = useMotionValue(0);
  const pullTranslate = useTransform(pull, (v) => `0 ${v}px`);
  const [panelList, setPanelList] = useState<HTMLDivElement | null>(null);

  // A swipe down on the panel's list, once it is scrolled to the top, pulls the panel down instead of
  // scrolling. Touch listeners must not be passive to stop the scroll, so they are added by hand.
  useEffect(() => {
    if (!panelList) return;
    let start: number | null = null;
    const onStart = (e: TouchEvent) => {
      start = panelList.scrollTop <= 0 ? e.touches[0].clientY : null;
    };
    const onMove = (e: TouchEvent) => {
      if (start === null) return;
      const dy = e.touches[0].clientY - start;
      if (dy <= 0 && pull.get() === 0) {
        start = null; // an upward swipe scrolls the list as usual
        return;
      }
      e.preventDefault();
      pull.set(Math.max(0, dy));
    };
    const onEnd = () => {
      if (start === null) return;
      start = null;
      if (pull.get() > 80) setSelected(null);
      else animate(pull, 0, { type: "spring", damping: 30, stiffness: 300 });
    };
    panelList.addEventListener("touchstart", onStart, { passive: true });
    panelList.addEventListener("touchmove", onMove, { passive: false });
    panelList.addEventListener("touchend", onEnd);
    panelList.addEventListener("touchcancel", onEnd);
    return () => {
      panelList.removeEventListener("touchstart", onStart);
      panelList.removeEventListener("touchmove", onMove);
      panelList.removeEventListener("touchend", onEnd);
      panelList.removeEventListener("touchcancel", onEnd);
    };
  }, [panelList, pull]);

  const scrollTo = (selector: string, smooth: boolean, offset = 8) => {
    const el = scroller.current?.querySelector<HTMLElement>(selector);
    if (el && scroller.current)
      scroller.current.scrollTo({
        top: el.offsetTop - offset,
        behavior: smooth ? "smooth" : "auto",
      });
  };

  /** Today turns into a filled button once this month is out of view. */
  const onScroll = () => {
    const list = scroller.current;
    const month = list?.querySelector<HTMLElement>(`[data-month="${today.slice(0, 7)}"]`);
    if (!list || !month) return;
    const mid = list.scrollTop + 60;
    setScrolledAway(!(month.offsetTop <= mid && month.offsetTop + month.offsetHeight > mid));
  };
  const away = scrolledAway || (view === "Month" && selected !== null && selected !== today);
  const switchTo = (next: View) => {
    setView(next);
    setOpenMonth(null);
    setScrolledAway(false);
  };

  useEffect(() => {
    if (bookings && view === "Month") scrollTo(`[data-month="${openMonth ?? today.slice(0, 7)}"]`, false);
    // When the bookings have loaded and each time the Month view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings === undefined, view]);

  const pick = (day: string) => {
    setSelected(day);
    pull.set(0);
    setRange(7);
    setTimeout(() => scrollTo(`[data-day="${day}"]`, true, 60), 50);
  };

  const agenda: { day: string; items: LocalBooking[] }[] = [];
  if (selected)
    for (let i = 0; i <= range; i++) {
      const day = plusDays(selected, i);
      const items = byDay.get(day);
      if (items || i === 0) agenda.push({ day, items: items ?? [] });
    }
  const addFor = view === "Month" && selected && selected >= today ? selected : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div className="flex items-center gap-1 pt-[max(env(safe-area-inset-top),12px)] pr-3 pl-5">
        <SyncPill />
        <span className="flex-1" />
        <button
          onClick={() => {
            setSelected(null);
            setScrolledAway(false);
            if (view === "Month") scrollTo(`[data-month="${today.slice(0, 7)}"]`, true);
            else setTodaySignal(todaySignal + 1);
          }}
          className={`my-1 h-9 rounded-full px-3.5 text-[17px] transition-colors ${away ? "bg-today font-bold text-white" : "text-today"}`}
        >
          Today
        </button>
        <button onClick={() => onAdd(addFor)} aria-label="Add ticket" className="flex size-11 items-center justify-center">
          <Icon d={paths.plus} stroke="var(--color-today)" width={2.4} />
        </button>
      </div>

      <div className="px-5 pt-2 pb-3">
        <div role="group" aria-label="Calendar view" className="grid grid-cols-5 gap-0.5 rounded-xl bg-[#eeeef0] p-[3px]">
          {VIEWS.map((v) => (
            <button
              key={v}
              onClick={() => switchTo(v)}
              aria-pressed={v === view}
              className={`h-[38px] rounded-[10px] text-sm whitespace-nowrap transition-colors ${v === view ? "bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "font-medium"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === "Month" && (
        <>
          <div className="grid grid-cols-7 border-b-[0.5px] border-[#d1d1d6] px-3 pt-2 pb-1.5">
            {WEEKDAYS.map((d, i) => (
              <span key={i} className="text-center text-[13px] text-secondary">
                {d}
              </span>
            ))}
          </div>

          {/* The panel floats over the list, which keeps its full height: a swipe right after closing scrolls at once. */}
          <div className="relative min-h-0 flex-1">
            <div
              ref={scroller}
              onScroll={onScroll}
              className={`relative h-full overflow-y-auto overscroll-contain px-3 ${selected ? "pb-[360px]" : ""}`}
            >
              {months.map((month) => {
                const key = format(month, "yyyy-MM");
                const blanks = getDay(month);
                return (
                  <section key={key} data-month={key} className="flex flex-col gap-1.5 pt-4 pb-2">
                    <h2 className={`px-2 text-[22px] font-bold ${key === today.slice(0, 7) ? "text-today" : ""}`}>
                      {format(month, month.getFullYear() === parseISO(today).getFullYear() ? "MMMM" : "MMMM yyyy")}
                    </h2>
                    <div className="grid grid-cols-7">
                      {Array.from({ length: blanks }, (_, i) => (
                        <span key={`b${i}`} />
                      ))}
                      {Array.from({ length: getDaysInMonth(month) }, (_, i) => {
                        const day = `${key}-${String(i + 1).padStart(2, "0")}`;
                        const items = byDay.get(day) ?? [];
                        const isToday = day === today;
                        const isSelected = day === selected;
                        return (
                          <button
                            key={day}
                            data-day={day}
                            onClick={() => pick(day)}
                            aria-label={`${format(parseISO(day), "EEEE d MMMM yyyy")}${items.length ? `, ${items.length} ticket${items.length > 1 ? "s" : ""}` : ""}${isToday ? ", today" : ""}`}
                            className="group flex h-[50px] min-w-0 flex-col items-center gap-[3px] pt-1 hover:filter-none!"
                          >
                            <span
                              className={`flex size-8 items-center justify-center rounded-full text-lg transition-colors ${
                                isSelected
                                  ? `font-bold text-white ${isToday ? "bg-today" : "bg-label"}`
                                  : `group-hover:bg-separator ${isToday ? "font-bold text-today" : day < today ? "text-[#8e8e93]" : items.length ? "font-bold" : ""}`
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="flex h-1.5 gap-[3px]">
                              {items.slice(0, 3).map((b) => (
                                <span key={b.id} className="size-1.5 rounded-full" style={{ background: tone(b, today).dot }} />
                              ))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            <AnimatePresence>
              {selected && (
                <motion.div
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{
                    y: "100%",
                    pointerEvents: "none",
                    transition: { duration: 0.2, ease: "easeIn" },
                  }}
                  transition={{ type: "spring", damping: 30, stiffness: 300 }}
                  drag="y"
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.6 }}
                  onDragEnd={(_, info) => info.offset.y > 80 && setSelected(null)}
                  style={{ translate: pullTranslate }}
                  className="absolute inset-x-0 bottom-0 flex h-[360px] flex-col rounded-t-3xl bg-grouped shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.18)]"
                >
                  <div className="flex justify-center pt-2">
                    <span className="h-[5px] w-9 rounded-full bg-[#c7c7cc]" />
                  </div>
                  <div className="flex items-center py-1.5 pr-3 pl-5">
                    <h2 className="flex-1 text-[22px] font-bold">{dayLabel(selected)}</h2>
                    <button onClick={() => setSelected(null)} aria-label="Close" className="flex size-11 items-center justify-center">
                      <span className="flex size-[30px] items-center justify-center rounded-full bg-[#e3e3e8]">
                        <Icon d={paths.close} size={14} stroke="#6e6e73" width={3} />
                      </span>
                    </button>
                  </div>
                  <div ref={setPanelList} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-5 pt-1 pb-4">
                    {agenda.map(({ day, items }) => (
                      <div key={day} className="flex flex-col gap-2.5">
                        {day !== selected && <span className="pt-2 text-[17px] font-bold">{dayLabel(day)}</span>}
                        {day === selected && !items.length && <span className="py-1 text-[17px] text-secondary">No tickets this day</span>}
                        {items.map((b) => (
                          <TicketRow key={b.id} booking={b} today={today} onOpen={() => onOpen(b.id)} />
                        ))}
                      </div>
                    ))}
                    {agenda.length === 1 && <span className="text-[15px] text-secondary">No other trips in the next {range} days</span>}
                    <button onClick={() => setRange(range + 30)} className="min-h-11 self-center text-[17px] text-link">
                      Show more
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </>
      )}
      {view === "Week" && <WeekView byDay={byDay} months={months} today={today} todaySignal={todaySignal} onAway={setScrolledAway} onOpen={onOpen} />}
      {(view === "Day" || view === "3 Days") && (
        <DaysView
          key={view}
          columns={view === "Day" ? 1 : 3}
          byDay={byDay}
          months={months}
          today={today}
          todaySignal={todaySignal}
          onAway={setScrolledAway}
          onOpen={onOpen}
        />
      )}
      {view === "Year" && (
        <YearView
          byDay={byDay}
          months={months}
          today={today}
          todaySignal={todaySignal}
          onAway={setScrolledAway}
          onPickMonth={(month) => {
            setOpenMonth(month);
            setView("Month");
            setScrolledAway(month !== today.slice(0, 7));
          }}
        />
      )}

      <div className={`px-5 pt-3 pb-3.5 ${view === "Month" && !selected ? "bg-white" : "bg-grouped"}`}>
        <BigButton onClick={() => onAdd(addFor)}>
          <Icon d={paths.plus} size={22} width={2.8} />
          {addFor ? `Add Ticket for ${format(parseISO(addFor), "d MMM")}` : "Add Ticket"}
        </BigButton>
      </div>
    </div>
  );
}
