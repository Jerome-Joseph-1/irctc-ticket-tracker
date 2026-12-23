"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import useSWR from "swr";
import { useDebounce } from "use-debounce";
import type { Place, ServiceMatch } from "@/lib/api/schemas";
import { api } from "@/lib/client/api";
import { format, parseISO } from "date-fns";
import type { LocalBooking } from "@/lib/client/db";
import { dayLabel, dayWord, placeName } from "@/lib/client/format";
import { useBookings } from "@/lib/client/hooks";
import { plusDays, todayInIndia } from "@/lib/dates";
import { providers } from "@/providers";
import { RouteMapButton } from "./route-map";
import { Coaches, coachesOf, StopList } from "./schedule";
import { Icon, Spinner, paths } from "./ui";

/** The first ticket type whose source can be searched. */
const kind = providers.find((p) => p.finder)?.kind ?? "";

/** An API answer, or a thrown error for SWR to keep. */
const answer = <T,>(call: Promise<{ data?: T; error?: unknown }>) =>
  call.then(({ data, error }) => {
    if (!data) throw error ?? new Error("No answer");
    return data;
  });

const WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const runsLabel = (days?: string[]) =>
  !days?.length ? "" : days.length === 7 ? "Runs daily" : `Runs ${WEEK.filter((d) => days.includes(d)).map((d) => d[0] + d.slice(1).toLowerCase()).join(" ")}`;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
function journey({ from, to }: ServiceMatch) {
  if (!from || !to) return "";
  const total = (to.dayOffset - from.dayOffset) * 1440 + minutes(to.time) - minutes(from.time);
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

const field = "flex h-11 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary lg:rounded-sm lg:border lg:border-black/8 lg:bg-white lg:inset-shadow-well lg:focus-within:border-link";
const input = "h-10 min-w-0 flex-1 bg-transparent text-[17px] text-label outline-none lg:text-[15px]";

/** Grey cards in the shape of the results, while the first answer loads. */
function Placeholder({ tall }: { tall?: boolean }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-2">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className={`card flex animate-pulse flex-col justify-center gap-2 px-3.5 ${tall ? "h-[88px]" : "h-[52px]"}`} style={{ animationDelay: `${i * 120}ms` }}>
          {tall && <span className="h-4 w-32 rounded bg-grouped" />}
          <span className="h-3.5 rounded bg-grouped" style={{ width: `${70 - i * 8}%` }} />
        </div>
      ))}
    </div>
  );
}

/** Why a list is empty: still loading, offline or failed, or nothing matched. */
function Note({ loading, error, empty, tall }: { loading: boolean; error: unknown; empty: string; tall?: boolean }) {
  if (loading && !error) return <Placeholder tall={tall} />;
  const text = error ? "Couldn't reach the timetable service. Check your connection and try again." : empty;
  return <p className="px-2 py-6 text-center text-[15px] text-secondary">{text}</p>;
}

/** One service's full timetable, with the searched stations in bold. */
function Timetable({ service, from, to, onBack }: { service: ServiceMatch; from?: string; to?: string; onBack?: () => void }) {
  const { data, error, isLoading } = useSWR(["schedule", service.serviceNumber], () =>
    answer(api.POST("/schedules/lookup", { body: { kind, services: [{ serviceNumber: service.serviceNumber }] } })),
  );
  const schedule = data?.schedules[0];
  const stops = schedule?.stops ?? [];
  const board = from ? stops.findIndex((s) => s.place.code === from) : -1;
  const leave = to ? stops.findIndex((s, i) => i > board && s.place.code === to) : -1;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-4 pb-8 lg:px-7 lg:pt-5">
      {onBack && (
        <button onClick={onBack} className="-ml-1 flex h-11 items-center gap-1 self-start text-[17px] text-link">
          <Icon d={paths.back} size={22} width={2.4} />
          Results
        </button>
      )}
      <div className="flex flex-col gap-1 pb-4">
        <span className="text-[15px] text-secondary tabular-nums">Train {service.serviceNumber}</span>
        <h2 className="text-[26px] leading-tight font-extrabold tracking-tight">{schedule?.serviceName ?? service.serviceName}</h2>
        <span className="text-[15px] text-secondary">{runsLabel(schedule?.runsOn ?? service.runsOn)}</span>
      </div>
      {!!stops[Math.max(board, 0)]?.coaches?.length && (
        <section className="card mb-4 flex flex-col gap-3 px-5 py-[18px]">
          <h3 className="text-lg font-bold">Coach position</h3>
          <Coaches coaches={stops[Math.max(board, 0)].coaches!} />
        </section>
      )}
      {schedule ? (
        <section className="card flex flex-col gap-2 px-5 py-[18px]">
          <div className="flex items-baseline justify-between">
            <h3 className="text-lg font-bold">{stops.length} stops</h3>
            <span className="text-[13px] text-secondary">Arr · Dep</span>
          </div>
          <StopList stops={stops} board={board} leave={leave >= 0 ? leave : -1} />
          <RouteMapButton schedule={schedule} trip={board >= 0 && leave >= 0 ? { board, leave } : undefined} className="mt-1 h-11 rounded-xl bg-grouped text-[17px]" />
        </section>
      ) : (
        <Note loading={isLoading} error={error} empty="This train's timetable isn't available right now." tall />
      )}
    </div>
  );
}

const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const halt = (arrival?: string | null, departure?: string | null) => (arrival && departure ? `${(clock(departure) - clock(arrival) + 1440) % 1440} min` : "");

/** Desktop: the full timetable as a table, with the stops of the traveller's own trip on this train marked. */
function TimetableTable({ service, from, to, trip, onOpen }: { service: ServiceMatch; from?: string; to?: string; trip?: LocalBooking; onOpen: (id: string) => void }) {
  const { data, error, isLoading } = useSWR(["schedule", service.serviceNumber], () =>
    answer(api.POST("/schedules/lookup", { body: { kind, services: [{ serviceNumber: service.serviceNumber }] } })),
  );
  const schedule = data?.schedules[0];
  const stops = schedule?.stops ?? [];
  const boardCode = from ?? (trip?.boardingAt ?? trip?.origin)?.code;
  const board = boardCode ? stops.findIndex((s) => s.place.code === boardCode) : -1;
  const leaveCode = to ?? trip?.destination?.code;
  const leave = leaveCode ? stops.findIndex((s, i) => i > board && s.place.code === leaveCode) : -1;
  const start = trip?.travelDate && board >= 0 ? plusDays(trip.travelDate, -stops[board].dayOffset) : null;
  const coaches = stops[Math.max(board, 0)]?.coaches;
  const runs: string[] = schedule?.runsOn ?? service.runsOn ?? [];
  const today = todayInIndia();
  const th = "px-2.5 py-2.5 text-xs font-semibold text-secondary";
  return (
    <section aria-label="Timetable" className="card flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-start gap-4 border-b border-[#ededf0] px-[22px] pt-[18px] pb-3.5">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <h2 className="text-[22px] font-bold tracking-tight">
            {service.serviceNumber} {schedule?.serviceName ?? service.serviceName}
          </h2>
          {stops.length > 1 && (
            <span className="text-sm text-secondary">
              {placeName(stops[0].place)} → {placeName(stops.at(-1)!.place)} · {stops.length} stops
            </span>
          )}
        </div>
        {!!runs.length && (
          <div className="flex flex-col items-end gap-1.5">
            <span className="flex gap-1">
              {WEEK.map((d) => (
                <span key={d} title={d} className={`flex size-6 items-center justify-center rounded-full text-[11px] font-semibold ${runs.includes(d) ? "bg-brand-soft text-brand-text" : "bg-grouped text-[#aeaeb2]"}`}>
                  {d[0]}
                </span>
              ))}
            </span>
            <span className="text-xs text-secondary">{runsLabel(runs)}</span>
          </div>
        )}
        {schedule && (
          <RouteMapButton
            schedule={schedule}
            trip={board >= 0 && leave >= 0 ? { board, leave } : undefined}
            className="h-10 rounded-xl bg-grouped px-4 text-[15px] font-semibold"
          />
        )}
      </div>
      {trip?.travelDate && (
        <div className="mx-[22px] mt-3 flex items-center gap-2.5 rounded-xl bg-brand-soft px-3 py-2.5 text-[13.5px] text-brand-text shadow-[inset_0_0_0_1px_rgb(17_105_47/0.1)]">
          <Icon d={paths.calendar} size={16} />
          <span className="flex-1">
            <b className="font-semibold">You&apos;re on this train {trip.travelDate === today ? "today" : trip.travelDate === plusDays(today, 1) ? "tomorrow" : `on ${dayLabel(trip.travelDate)}`}.</b> Dates below follow your trip.
          </span>
          <button onClick={() => onOpen(trip.id)} className="font-semibold text-link">
            Open trip
          </button>
        </div>
      )}
      {!!coaches?.length && (
        <div className="mx-[22px] mt-3 flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold text-secondary">Coach position</h3>
          <Coaches coaches={coaches} yours={trip ? coachesOf(trip) : []} />
        </div>
      )}
      {schedule ? (
        <div className="min-h-0 flex-1 overflow-auto px-3 pt-1.5 pb-3">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr>
                <th className={`${th} w-7`} />
                <th className={`${th} text-left`}>Station</th>
                <th className={`${th} text-right`}>Arrives</th>
                <th className={`${th} text-right`}>Departs</th>
                <th className={`${th} text-right`}>Halt</th>
                <th className={`${th} text-left`}>{start ? "Date" : "Day"}</th>
              </tr>
            </thead>
            <tbody>
              {stops.map((stop, i) => {
                const yours = i === board || i === leave;
                return (
                  <tr key={stop.seq} className={`border-t border-[#f0f0f3] ${yours ? "bg-[#f4fbf6]" : "hover:bg-[#f7f7fa]"}`}>
                    <td className="px-2.5 py-2">
                      <span className={`mx-auto block rounded-full border-2 ${yours ? "size-3 border-brand bg-brand" : "size-[9px] border-[#c7c7cc] bg-white"}`} />
                    </td>
                    <td className="px-2.5 py-2">
                      <span className="flex items-center gap-2">
                        <span className={yours ? "font-semibold" : ""}>{placeName(stop.place)}</span>
                        <span className="text-xs text-secondary">{stop.place.code}</span>
                        {yours && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-white">{i === board ? "Board" : "Get off"}</span>}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-right text-secondary tabular-nums">{stop.arrival ?? "—"}</td>
                    <td className={`px-2.5 py-2 text-right tabular-nums ${yours ? "font-semibold" : ""}`}>{stop.departure ?? "—"}</td>
                    <td className="px-2.5 py-2 text-right text-secondary tabular-nums">{halt(stop.arrival, stop.departure)}</td>
                    <td className="px-2.5 py-2 text-secondary">{start ? format(parseISO(plusDays(start, stop.dayOffset)), "EEE d MMM") : `Day ${stop.dayOffset + 1}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-5">
          <Note loading={isLoading} error={error} empty="This train's timetable isn't available right now." tall />
        </div>
      )}
    </section>
  );
}

/** A station field for the From and To search: shows the picked station, or what is being typed. */
function PlaceField({ label, place, editing, busy, text, onEdit, onText }: {
  label: string;
  busy: boolean;
  place: Place | null;
  editing: boolean;
  text: string;
  onEdit: () => void;
  onText: (text: string) => void;
}) {
  return (
    <label className={`${field} ${editing ? "ring-2 ring-link" : ""}`}>
      <span className="w-10 shrink-0 text-[15px]">{label}</span>
      <input
        value={editing ? text : place ? `${placeName(place)} (${place.code})` : ""}
        onFocus={onEdit}
        onChange={(e) => onText(e.target.value)}
        aria-label={`${label} station`}
        placeholder="Station name or code"
        className={input}
      />
      {editing && busy && <Spinner size={16} />}
    </label>
  );
}

/** Look up any train's timetable: by number or name, or among the trains between two stations. */
export function Lookup({ desktop, onOpen }: { desktop: boolean; onOpen: (id: string) => void }) {
  const [mode, setMode] = useState<"train" | "between">("train");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [editing, setEditing] = useState<"from" | "to" | null>(null);
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<ServiceMatch | null>(null);
  const bookings = useBookings();
  const [typed] = useDebounce(editing ? text.trim() : q.trim(), 250);

  const stations = useSWR(editing && typed.length >= 2 ? ["places", typed] : null, () => answer(api.GET("/places", { params: { query: { kind, q: typed } } })), {
    keepPreviousData: true,
  });
  const byName = useSWR(mode === "train" && typed.length >= 2 ? ["services", typed] : null, () => answer(api.GET("/services", { params: { query: { kind, q: typed } } })), {
    keepPreviousData: true,
  });
  const between = useSWR(mode === "between" && !editing && from?.code && to?.code ? ["between", from.code, to.code] : null, () =>
    answer(api.GET("/services", { params: { query: { kind, from: from!.code!, to: to!.code! } } })),
  );

  const active = mode === "between" ? (editing ? stations : between) : byName;
  const typing = (editing ? text.trim() : q.trim()) !== typed;
  /** A search is on its way: the person is still typing, or the answer has not come back. */
  const busy = (typing && (editing ? text : q).trim().length >= 2) || active.isValidating;

  const edit = (which: "from" | "to") => {
    setEditing(which);
    setText("");
  };
  const choose = (place: Place) => {
    if (editing === "from") setFrom(place);
    else setTo(place);
    setEditing(editing === "from" && !to ? "to" : null);
    setText("");
  };

  const row = "card flex w-full items-center gap-3 px-3.5 py-3 text-left transition-shadow duration-200 hover:filter-none!";
  const isSelected = (s: ServiceMatch) => desktop && selected?.serviceNumber === s.serviceNumber;

  let results;
  if (mode === "between" && editing) {
    const list = stations.data?.places ?? [];
    results = list.length ? (
      list.map((p) => (
        <button key={p.code} onClick={() => choose(p)} className={row}>
          <span className="w-14 shrink-0 text-[15px] font-bold text-secondary">{p.code}</span>
          <span className="truncate text-base font-semibold">{placeName(p)}</span>
        </button>
      ))
    ) : (
      <Note loading={stations.isLoading || (typing && text.trim().length >= 2)} error={stations.error} empty={typed.length < 2 ? "Type at least 2 letters of a station." : "No stations match."} />
    );
  } else {
    const found = mode === "train" ? byName : between;
    const list = found.data?.services ?? [];
    const empty = mode === "train" ? (typed.length < 2 ? "Type a train number, like 12951, or part of its name." : "No trains match.") : !from || !to ? "Pick the stations you travel between." : "No direct trains between these stations.";
    results = list.length ? (
      list.map((s) => (
        <button key={s.serviceNumber} onClick={() => setSelected(s)} aria-current={isSelected(s) || undefined} className={`${row} ${isSelected(s) ? "shadow-[0_0_0_2px_var(--color-link)]!" : ""}`}>
          {s.from && s.to ? (
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2 text-lg font-bold tabular-nums">
                {s.from.time}
                <span className="text-sm font-normal text-secondary">→</span>
                {s.to.time}
                {s.to.dayOffset > s.from.dayOffset && <span className="text-xs font-semibold text-secondary">+{s.to.dayOffset - s.from.dayOffset}</span>}
                <span className="ml-auto text-[13px] font-normal text-secondary">{journey(s)}</span>
              </span>
              <span className="line-clamp-2 text-[15px] font-semibold">
                {s.serviceNumber} · {s.serviceName}
              </span>
              <span className="text-[13px] text-secondary">{runsLabel(s.runsOn)}</span>
            </span>
          ) : (
            <>
              <span className="w-14 shrink-0 text-[15px] font-bold tabular-nums">{s.serviceNumber}</span>
              <span className="line-clamp-2 min-w-0 flex-1 text-base font-semibold">{s.serviceName}</span>
            </>
          )}
          <Icon d={paths.chevron} size={16} stroke="#c4c4c7" width={2.4} />
        </button>
      ))
    ) : (
      <Note loading={found.isLoading || (mode === "train" && typing && q.trim().length >= 2)} error={found.error} empty={empty} tall={mode === "between"} />
    );
  }

  const switchMode = (m: "train" | "between") => {
    setMode(m);
    setSelected(null);
    setEditing(m === "between" && !from ? "from" : null);
    setText("");
  };
  const today = todayInIndia();
  const upcoming = (bookings ?? []).filter((b) => b.serviceNumber && b.travelDate && b.travelDate >= today);
  /** The traveller's own upcoming trains, soonest first, for desktop's empty search. */
  const mine = [...new Map(upcoming.map((b) => [b.serviceNumber!, b])).values()].map((b) => ({
    service: { serviceNumber: b.serviceNumber!, serviceName: b.serviceName ?? "" },
    sub: [dayWord(b.travelDate!, today), [(b.boardingAt ?? b.origin)?.code, b.destination?.code].filter(Boolean).join(" → ")].filter(Boolean).join(" · "),
  }));

  const searchFields = (
    mode === "train" ? (
      <label className={field}>
        <Icon d={paths.search} size={desktop ? 16 : 18} width={2.4} />
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Train number or name" placeholder="12951 or Rajdhani" autoFocus={desktop} className={input} />
        {busy && <Spinner size={16} />}
      </label>
    ) : (
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <PlaceField label="From" place={from} editing={editing === "from"} busy={busy} text={text} onEdit={() => edit("from")} onText={setText} />
          <PlaceField label="To" place={to} editing={editing === "to"} busy={busy} text={text} onEdit={() => edit("to")} onText={setText} />
        </div>
        <button
          onClick={() => {
            setFrom(to);
            setTo(from);
            setEditing(null);
          }}
          aria-label="Swap stations"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-link shadow-[0_1px_2px_rgba(0,0,0,0.06)] lg:rounded-sm lg:shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_1px_2px_rgb(0_0_0/0.06)]"
        >
          <Icon d={paths.swap} size={18} width={2.2} />
        </button>
      </div>
    )
  );

  const list = (
    <section aria-label="Find a train" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3">
        <h1 className="text-[34px] font-extrabold tracking-tight">Train schedules</h1>
        <div role="group" aria-label="Search by" className="grid grid-cols-2 gap-0.5 rounded-[11px] bg-[#e6e6eb] p-[3px]">
          {(["train", "between"] as const).map((m) => (
            <button
              key={m}
              onClick={() => switchMode(m)}
              aria-pressed={m === mode}
              className={`h-9 rounded-lg text-[15px] ${m === mode ? "bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "font-medium"}`}
            >
              {m === "train" ? "Train number or name" : "Between stations"}
            </button>
          ))}
        </div>
        {searchFields}
      </div>
      <div aria-busy={busy} className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-4 transition-opacity duration-200 ${busy && active.data ? "opacity-50" : ""}`}>
        {results}
      </div>
    </section>
  );

  const detail = selected && (
    <motion.div
      key={selected.serviceNumber}
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 32, stiffness: 320 }}
      className="absolute inset-0 z-30 flex flex-col bg-grouped"
    >
      <Timetable service={selected} from={mode === "between" ? from?.code : undefined} to={mode === "between" ? to?.code : undefined} onBack={() => setSelected(null)} />
    </motion.div>
  );

  if (desktop) {
    const service = selected ?? (mode === "train" ? mine[0]?.service : undefined);
    const trip = service && upcoming.find((b) => b.serviceNumber === service.serviceNumber);
    const segment = (on: boolean) => `h-[30px] rounded-[9px] px-3.5 text-[13.5px] ${on ? "bg-white font-semibold shadow-tab" : "font-medium"}`;
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-6 pt-[18px] pb-5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] font-bold tracking-tight">Train schedules</h1>
          <span className="flex-1" />
          <div role="group" aria-label="Search by" className="flex rounded-xl bg-[#e3e3e8] p-[3px] inset-shadow-well">
            {(["train", "between"] as const).map((m) => (
              <button key={m} onClick={() => switchMode(m)} aria-pressed={m === mode} className={segment(m === mode)}>
                {m === "train" ? "Train" : "Between stations"}
              </button>
            ))}
          </div>
        </header>
        <div className="flex min-h-0 flex-1 gap-5">
          <aside aria-label="Find a train" className="flex w-[300px] shrink-0 flex-col gap-3.5">
            {searchFields}
            <div aria-busy={busy} className={`-mx-4 -mb-10 flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pb-10 transition-opacity duration-200 ${busy && active.data ? "opacity-50" : ""}`}>
              {mode === "train" && typed.length < 2 && mine.length ? (
                <section className="card p-1.5">
                  <h2 className="px-2.5 pt-2.5 pb-1.5 text-xs font-semibold text-secondary">Your trains</h2>
                  {mine.map(({ service: s, sub }) => (
                    <button
                      key={s.serviceNumber}
                      onClick={() => setSelected(s)}
                      aria-current={s.serviceNumber === service?.serviceNumber || undefined}
                      className={`flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left ${s.serviceNumber === service?.serviceNumber ? "bg-[#e6f0fc]" : "hover:bg-grouped"}`}
                    >
                      <span className={`w-[52px] text-sm font-semibold tabular-nums ${s.serviceNumber === service?.serviceNumber ? "text-link" : ""}`}>{s.serviceNumber}</span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">{s.serviceName || `Train ${s.serviceNumber}`}</span>
                        <span className="truncate text-xs text-secondary">{sub}</span>
                      </span>
                    </button>
                  ))}
                </section>
              ) : (
                results
              )}
            </div>
            {mode === "train" && typed.length < 2 && mine.length > 0 && (
              <span className="px-1.5 text-[12.5px] text-secondary">Timetables for your trains are saved on this computer, so they work offline.</span>
            )}
          </aside>
          {service ? (
            <TimetableTable
              key={service.serviceNumber}
              service={service}
              from={mode === "between" ? from?.code : undefined}
              to={mode === "between" ? to?.code : undefined}
              trip={mode === "train" ? trip : undefined}
              onOpen={onOpen}
            />
          ) : (
            <section className="card flex flex-1 items-center justify-center">
              <p className="text-[15px] text-secondary">Pick a train to see all its stops.</p>
            </section>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-grouped">
      {list}
      <AnimatePresence>{detail}</AnimatePresence>
    </div>
  );
}
