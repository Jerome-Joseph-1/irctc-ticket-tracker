"use client";

import { format, parseISO } from "date-fns";
import { motion, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, useRef, useState } from "react";
import { Drawer } from "vaul";
import type { LocalBooking } from "@/lib/client/db";
import { isConfirmed, statusWord, placeName, routeLabel } from "@/lib/client/format";
import { useBookings, useDesktop } from "@/lib/client/hooks";
import { requestSync } from "@/lib/client/sync";
import { todayInIndia } from "@/lib/dates";
import { tone } from "./calendar";
import { BigButton, Icon, SyncPill, paths } from "./ui";

const PULL = 70;

/** Every typed word appears in the train, PNR or a station. */
export function matches(booking: LocalBooking, q: string) {
  if (!q) return true;
  const text = [booking.serviceNumber, booking.serviceName, booking.reference, booking.origin?.code, booking.destination?.code, placeName(booking.origin), placeName(booking.boardingAt), placeName(booking.destination)]
    .join(" ")
    .toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

type DateFilter = { mode: "on" | "after" | "before"; date: string };
type Filters = { past: boolean; trains: string[]; date: DateFilter | null };
const NONE: Filters = { past: false, trains: [], date: null };
const DATE_WORDS = { on: "On", after: "After", before: "Before" } as const;

function inFilters(b: LocalBooking, f: Filters, today: string) {
  const day = b.travelDate;
  if (!f.past && day && day < today) return false;
  if (f.trains.length && !f.trains.includes(b.serviceNumber ?? "")) return false;
  if (f.date && (!day || (f.date.mode === "on" ? day !== f.date.date : f.date.mode === "after" ? day < f.date.date : day > f.date.date))) return false;
  return true;
}

const chip = (on: boolean) =>
  `flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[15px] font-semibold whitespace-nowrap lg:h-8 lg:px-3 lg:text-sm ${on ? "bg-label text-white" : "bg-white text-label"}`;

function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={chip(on)}>
      {label}
      <span className="lg:hidden">
        <Icon d="M6 9l6 6 6-6" size={12} width={3} />
      </span>
    </button>
  );
}

/**
 * Tickets without a date first, then by month: upcoming only unless "Including past" or a date filter is on.
 * On wide screens the list sits beside `detail` of the `selected` trip, or of the first one.
 */
export function Trips({ onOpen, selected, detail }: { onOpen: (id: string) => void; selected?: string | null; detail?: (id: string) => ReactNode }) {
  const bookings = useBookings();
  const desktop = useDesktop();
  const today = todayInIndia();
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(NONE);
  const [sheet, setSheet] = useState<"train" | "date" | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const pull = useMotionValue(0);
  const spin = useTransform(pull, [0, PULL], [0, 360]);
  const start = useRef<number | null>(null);

  const found = (bookings ?? []).filter((b) => matches(b, q.trim()) && inFilters(b, filters, today));
  const groups: { title: string; items: LocalBooking[] }[] = [];
  const undated = found.filter((b) => !b.travelDate);
  if (undated.length) groups.push({ title: "Needs a date", items: undated });
  for (const b of found.filter((b) => b.travelDate)) {
    const date = parseISO(b.travelDate!);
    const title = format(date, date.getFullYear() === parseISO(today).getFullYear() ? "MMMM" : "MMMM yyyy");
    if (groups.at(-1)?.title === title) groups.at(-1)!.items.push(b);
    else groups.push({ title, items: [b] });
  }
  const anyFilter = filters.past || filters.trains.length > 0 || filters.date !== null;
  const clear = () => {
    setFilters(NONE);
    setQ("");
  };

  const onTouchStart = (e: React.TouchEvent) => {
    start.current = list.current?.scrollTop === 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (start.current !== null) pull.set(Math.min(PULL * 1.4, Math.max(0, (e.touches[0].clientY - start.current) / 2)));
  };
  const onTouchEnd = () => {
    if (pull.get() >= PULL) requestSync();
    start.current = null;
    pull.set(0);
  };

  const sheetView = sheet && (
    <FilterSheet
      kind={sheet}
      filters={filters}
      trains={[...new Map((bookings ?? []).filter((b) => b.serviceNumber).map((b) => [b.serviceNumber!, routeLabel(b)])).entries()]}
      today={today}
      onApply={(next) => {
        setFilters(next);
        setSheet(null);
      }}
      onClose={() => setSheet(null)}
    />
  );
  const empty = bookings && !groups.length && (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <span className="text-xl font-bold">{q || anyFilter || bookings.length ? "No trips found" : "No trips yet"}</span>
      {(q || anyFilter) && (
        <button onClick={clear} className="h-11 px-4 text-[17px] text-link">
          Clear filters
        </button>
      )}
    </div>
  );
  const search = (
    <label className="flex h-11 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary lg:h-10 lg:rounded-[10px]">
      <Icon d={paths.search} size={desktop ? 16 : 18} width={2.4} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search by train, station or PNR"
        placeholder={desktop ? "Search trains, stations, PNR" : "Train, station or PNR"}
        className="h-10 min-w-0 flex-1 bg-transparent text-[17px] text-label outline-none lg:text-[15px]"
      />
    </label>
  );
  const chips = (
    <>
      <Chip on={desktop || filters.past} label={filters.past ? "Including past" : "Upcoming"} onClick={() => setFilters({ ...filters, past: !filters.past })} />
      <Chip
        on={filters.trains.length > 0}
        label={filters.trains.length === 1 ? `Train ${filters.trains[0]}` : filters.trains.length ? `${filters.trains.length} trains` : desktop ? "Any train" : "Train"}
        onClick={() => setSheet("train")}
      />
      <Chip
        on={filters.date !== null}
        label={filters.date ? `${DATE_WORDS[filters.date.mode]} ${format(parseISO(filters.date.date), "d MMM")}` : desktop ? "Any date" : "Date"}
        onClick={() => setSheet("date")}
      />
      {anyFilter && (
        <button onClick={() => setFilters(NONE)} className="h-10 shrink-0 px-2 text-[15px] text-link lg:h-8">
          Clear
        </button>
      )}
    </>
  );

  if (desktop) {
    const current = found.some((b) => b.id === selected) ? selected! : found[0]?.id;
    return (
      <div className="flex min-h-0 flex-1">
        <section aria-label="Trips" className="flex w-[320px] shrink-0 flex-col border-r border-separator xl:w-[400px]">
          <div className="flex flex-col gap-3 px-5 pt-5 pb-3">
            <h1 className="text-[28px] font-extrabold tracking-tight">Trips</h1>
            {search}
            <div className="flex flex-wrap gap-2">{chips}</div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            {groups.map((group) => (
              <section key={group.title} className="flex flex-col gap-2">
                <h2 className="px-2 pt-4 pb-2 text-[17px] font-bold">{group.title}</h2>
                {group.items.map((b) => {
                  const date = b.travelDate ? parseISO(b.travelDate) : null;
                  const past = Boolean(b.travelDate && b.travelDate < today);
                  const waiting = !past && !isConfirmed(b);
                  return (
                    <button
                      key={b.id}
                      onClick={() => onOpen(b.id)}
                      aria-current={b.id === current ? "true" : undefined}
                      className={`card flex w-full items-center gap-3 px-3 py-3 text-left transition-shadow duration-200 hover:filter-none! ${b.id === current ? "shadow-[0_0_0_2px_var(--color-link)]!" : ""}`}
                    >
                      <span className="flex w-11 shrink-0 flex-col items-center">
                        <span className={`text-[11px] font-bold uppercase ${b.travelDate === today ? "text-today" : "text-secondary"}`}>{date ? format(date, "EEE") : "—"}</span>
                        <span className={`text-xl font-extrabold ${past ? "text-[#8e8e93]" : ""}`}>{date ? format(date, "d") : "?"}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={`truncate text-base font-semibold ${past ? "text-secondary" : ""}`}>{routeLabel(b)}</span>
                        <span className={`text-sm tabular-nums ${waiting ? "text-attention-text" : "text-secondary"}`}>
                          {[waiting && statusWord(b), b.serviceNumber, b.departureTime].filter(Boolean).join(" · ") || "No details yet"}
                        </span>
                      </span>
                      <span role="img" aria-label={past ? "Past trip" : isConfirmed(b) ? "Confirmed" : "Waiting"} className="mr-1 size-2.5 shrink-0 rounded-full" style={{ background: tone(b, today).dot }} />
                    </button>
                  );
                })}
              </section>
            ))}
            {empty}
          </div>
        </section>
        <section aria-label="Selected trip" className="flex min-w-0 flex-1 flex-col">
          {current && (
            <motion.div key={current} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: "easeOut" }} className="flex min-h-0 flex-1 flex-col">
              {detail?.(current)}
            </motion.div>
          )}
        </section>
        {sheetView}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-grouped">
      <div className="flex flex-col gap-3.5 px-5 pt-[max(env(safe-area-inset-top),56px)] pb-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[34px] font-bold tracking-tight">Trips</h1>
          <SyncPill />
        </div>
        {search}
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
          {chips}
        </div>
      </div>

      <motion.div style={{ height: pull }} className="flex shrink-0 items-center justify-center overflow-hidden text-secondary">
        <motion.span style={{ rotate: spin }}>
          <Icon d="M12 3a9 9 0 1 1-9 9" size={20} width={2.6} />
        </motion.span>
      </motion.div>

      <div ref={list} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-5 pt-1 pb-6">
        {groups.map((group) => (
          <section key={group.title} className="flex flex-col gap-2">
            <h2 className="pt-3 pb-1 text-[22px] font-bold">{group.title}</h2>
            {group.items.map((b) => {
              const date = b.travelDate ? parseISO(b.travelDate) : null;
              const past = Boolean(b.travelDate && b.travelDate < today);
              const isToday = b.travelDate === today;
              return (
                <button
                  key={b.id}
                  onClick={() => onOpen(b.id)}
                  className="flex items-center gap-3.5 rounded-[14px] bg-white px-4 py-3 text-left"
                >
                  <span className="flex w-11 shrink-0 flex-col items-center">
                    <span className={`text-[13px] ${isToday ? "text-today" : "text-secondary"}`}>{date ? format(date, "EEE") : "—"}</span>
                    <span className={`text-[22px] font-bold ${isToday ? "text-today" : past ? "text-[#8e8e93]" : ""}`}>{date ? format(date, "d") : "?"}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={`truncate text-[17px] font-semibold ${past ? "text-secondary" : ""}`}>{routeLabel(b)}</span>
                    <span className="text-[15px] text-secondary tabular-nums">{[b.serviceNumber, b.departureTime].filter(Boolean).join(" · ") || "No details yet"}</span>
                  </span>
                  <span role="img" aria-label={past ? "Past trip" : isConfirmed(b) ? "Confirmed" : "Waiting"} className="size-2.5 shrink-0 rounded-full" style={{ background: tone(b, today).dot }} />
                </button>
              );
            })}
          </section>
        ))}
        {empty}
      </div>

      {sheetView}
    </div>
  );
}

function FilterSheet({ kind, filters, trains, today, onApply, onClose }: {
  kind: "train" | "date";
  filters: Filters;
  trains: [string, string][];
  today: string;
  onApply: (filters: Filters) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(filters.trains);
  const [date, setDate] = useState<DateFilter>(filters.date ?? { mode: "after", date: today });
  const apply = () =>
    onApply(kind === "train" ? { ...filters, trains: picked } : { ...filters, date, past: date.mode !== "after" || filters.past });

  return (
    <Drawer.Root open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content className="app-column fixed inset-x-0 bottom-0 z-40 flex max-h-[90dvh] flex-col gap-4 rounded-t-2xl bg-grouped px-5 pt-2 pb-[max(env(safe-area-inset-bottom),34px)] outline-none">
          <Drawer.Handle />
          <Drawer.Title className="text-[22px] font-bold">{kind === "train" ? "Trains" : "Date"}</Drawer.Title>
          {kind === "train" ? (
            <div className="overflow-y-auto overscroll-contain rounded-[14px] bg-white px-4">
              {trains.map(([train, route]) => (
                <button
                  key={train}
                  onClick={() => setPicked(picked.includes(train) ? picked.filter((t) => t !== train) : [...picked, train])}
                  aria-pressed={picked.includes(train)}
                  className="flex min-h-[52px] w-full items-center gap-3 border-b-[0.5px] border-separator py-1 text-left last:border-b-0"
                >
                  <span className="flex flex-1 flex-col">
                    <span className="text-[17px]">{route}</span>
                    <span className="text-[15px] text-secondary">{train}</span>
                  </span>
                  <Icon d={paths.check} size={20} width={3} stroke={picked.includes(train) ? "var(--color-brand)" : "transparent"} />
                </button>
              ))}
              {!trains.length && <p className="py-4 text-[17px] text-secondary">No trains yet</p>}
            </div>
          ) : (
            <>
              <div role="group" aria-label="Date filter" className="grid grid-cols-3 gap-0.5 rounded-xl bg-[#e3e3e8] p-[3px]">
                {(["on", "after", "before"] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setDate({ ...date, mode })}
                    aria-pressed={date.mode === mode}
                    className={`h-10 rounded-[10px] text-[15px] font-semibold ${date.mode === mode ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : ""}`}
                  >
                    {DATE_WORDS[mode]}
                  </button>
                ))}
              </div>
              <label className="flex h-14 items-center gap-3 rounded-[14px] bg-white px-4">
                <span className="flex-1 text-[17px]">Date</span>
                <input
                  type="date"
                  value={date.date}
                  onChange={(e) => e.target.value && setDate({ ...date, date: e.target.value })}
                  className="h-10 rounded-lg bg-[#e3e3e8] px-2.5 text-[17px]"
                />
              </label>
            </>
          )}
          <BigButton onClick={apply}>Show trips</BigButton>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
