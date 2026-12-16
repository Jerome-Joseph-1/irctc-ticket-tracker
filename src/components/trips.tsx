"use client";

import { format, parseISO } from "date-fns";
import { motion, useMotionValue, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { Drawer } from "vaul";
import type { LocalBooking } from "@/lib/client/db";
import { isConfirmed, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { useBookings, useDesktop } from "@/lib/client/hooks";
import { requestSync } from "@/lib/client/sync";
import { plusDays, todayInIndia } from "@/lib/dates";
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
type Filters = { past: boolean; waiting: boolean; trains: string[]; date: DateFilter | null };
const NONE: Filters = { past: false, waiting: false, trains: [], date: null };
const DATE_WORDS = { on: "On", after: "After", before: "Before" } as const;

function inFilters(b: LocalBooking, f: Filters, today: string) {
  const day = b.travelDate;
  if (!f.past && day && day < today) return false;
  if (f.waiting && (isConfirmed(b) || (day && day < today))) return false;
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
 * On wide screens a table, starting from `query` searched in the sidebar, with the open trip `selected`.
 */
export function Trips({ onOpen, query = "", selected }: { onOpen: (id: string) => void; query?: string; selected?: string | null }) {
  const bookings = useBookings();
  const desktop = useDesktop();
  const today = todayInIndia();
  const [q, setQ] = useState(query);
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
  const anyFilter = filters.past || filters.waiting || filters.trains.length > 0 || filters.date !== null;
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
    const waiting = (bookings ?? []).filter((b) => b.travelDate && b.travelDate >= today && !isConfirmed(b)).length;
    const upcoming = (bookings ?? []).filter((b) => b.travelDate && b.travelDate >= today).length;
    const past = (bookings ?? []).filter((b) => b.travelDate && b.travelDate < today).length;
    const segment = (on: boolean) => `h-[30px] rounded-[9px] px-3.5 text-[13.5px] ${on ? "bg-white font-semibold shadow-tab" : "font-medium"}`;
    const filterChip = (on: boolean) =>
      `flex h-[34px] items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium ${on ? "border-[#ffd199] bg-attention-soft font-semibold text-attention-text" : "border-separator bg-white"}`;
    const th = "px-2 pt-3 pb-2.5 text-left text-xs font-semibold text-secondary";
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-6 pt-[18px] pb-5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] font-bold tracking-tight">Trips</h1>
          <span className="text-sm text-secondary">
            {upcoming} upcoming · {past} past
          </span>
          <span className="flex-1" />
          <label className="flex h-[38px] w-[320px] items-center gap-2 rounded-sm border border-black/8 bg-white px-3 text-secondary inset-shadow-well focus-within:border-link">
            <Icon d={paths.search} size={15} width={2.4} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search by train, station or PNR"
              placeholder="Search train, station or PNR"
              autoFocus={Boolean(query)}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-label outline-none"
            />
          </label>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="When" className="flex rounded-xl bg-[#e3e3e8] p-[3px] inset-shadow-well">
            <button onClick={() => setFilters({ ...filters, past: false })} aria-pressed={!filters.past} className={segment(!filters.past)}>
              Upcoming
            </button>
            <button onClick={() => setFilters({ ...filters, past: true })} aria-pressed={filters.past} className={segment(filters.past)}>
              Including past
            </button>
          </div>
          {(waiting > 0 || filters.waiting) && (
            <button onClick={() => setFilters({ ...filters, waiting: !filters.waiting })} aria-pressed={filters.waiting} className={filterChip(filters.waiting)}>
              <span className="size-[7px] rounded-full bg-attention" />
              Not confirmed · {waiting}
            </button>
          )}
          <button onClick={() => setSheet("train")} className={filterChip(false)}>
            {filters.trains.length === 1 ? `Train ${filters.trains[0]}` : filters.trains.length ? `${filters.trains.length} trains` : "Any train"}
            <Icon d="M6 9l6 6 6-6" size={12} width={2.6} />
          </button>
          <button onClick={() => setSheet("date")} className={filterChip(false)}>
            {filters.date ? `${DATE_WORDS[filters.date.mode]} ${format(parseISO(filters.date.date), "d MMM")}` : "Any date"}
            <Icon d="M6 9l6 6 6-6" size={12} width={2.6} />
          </button>
          {(anyFilter || q) && (
            <button onClick={clear} className="h-[34px] px-2 text-sm font-semibold text-link">
              Clear
            </button>
          )}
        </div>
        <section aria-label="Trip list" className="card min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_rgb(0_0_0/0.06),0_4px_8px_-6px_rgb(0_0_0/0.18)]">
              <tr>
                <th className={`${th} w-[78px] pl-5`}>Date</th>
                <th className={th}>Route</th>
                <th className={th}>Train</th>
                <th className={th}>Departs</th>
                <th className={th}>Arrives</th>
                <th className={th}>Class</th>
                <th className={th}>Seats</th>
                <th className={`${th} pr-5`}>PNR</th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.title}>
                <tr>
                  <td colSpan={8} className="border-t border-[#ededf0] bg-[#fafafc] px-5 pt-3.5 pb-1.5 text-[13px] font-bold">
                    {group.title}
                  </td>
                </tr>
                {group.items.map((b) => {
                  const date = b.travelDate ? parseISO(b.travelDate) : null;
                  const gone = Boolean(b.travelDate && b.travelDate < today);
                  const t = tone(b, today);
                  const people = b.travellers ?? [];
                  const seats = gone
                    ? "Travelled"
                    : isConfirmed(b)
                      ? people.map((p) => seatLabel(p.currentStatus ?? p.bookingStatus).replace(/^CNF · /, "")).filter(Boolean).slice(0, 2).join(", ")
                      : seatLabel(people.find((p) => p.currentStatus?.status && p.currentStatus.status !== "CNF")?.currentStatus);
                  const arrives = b.travelDate && b.arrivalDayOffset ? format(parseISO(plusDays(b.travelDate, b.arrivalDayOffset)), "EEE d") : b.arrivalTime ? "Same day" : "";
                  const codes = [(b.boardingAt ?? b.origin)?.code, b.destination?.code].filter(Boolean).join(" → ");
                  return (
                    <tr
                      key={b.id}
                      onClick={() => onOpen(b.id)}
                      className={`cursor-pointer border-t border-[#f0f0f3] transition-colors duration-150 ${b.id === selected ? "bg-[#eef5fe]" : "hover:bg-[#f7f7fa]"} ${gone ? "text-secondary" : ""}`}
                    >
                      <td className="py-2.5 pr-2 pl-5">
                        <span className="flex flex-col">
                          <span className={`text-[11px] font-semibold uppercase ${b.travelDate === today ? "text-today" : "text-secondary"}`}>{date ? format(date, "EEE") : "—"}</span>
                          <span className="text-lg font-bold">{date ? format(date, "d") : "?"}</span>
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <button onClick={() => onOpen(b.id)} className="flex flex-col gap-px text-left hover:filter-none!">
                          <span className="text-[14.5px] font-semibold">{routeLabel(b)}</span>
                          {codes && <span className="text-[12.5px] text-secondary">{codes}</span>}
                        </button>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="flex flex-col gap-px">
                          <span className="font-medium tabular-nums">{b.serviceNumber ?? "—"}</span>
                          {b.serviceName && <span className="text-[12.5px] text-secondary">{b.serviceName}</span>}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 font-semibold tabular-nums">{b.departureTime ?? "—"}</td>
                      <td className="px-2 py-2.5 tabular-nums">
                        <span className="flex flex-col gap-px">
                          <span>{b.arrivalTime ?? "—"}</span>
                          {arrives && <span className="text-[12.5px] text-secondary">{arrives}</span>}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">{b.travelClass ?? "—"}</td>
                      <td className="px-2 py-2.5">
                        {seats && (
                          <span className="inline-flex h-[26px] items-center rounded-full px-2.5 text-[12.5px] font-semibold whitespace-nowrap" style={{ background: t.bg, color: t.fg }}>
                            {seats}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-5 pl-2 text-secondary tabular-nums">{b.reference ? pnrLabel(b.reference) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
          {empty}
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
