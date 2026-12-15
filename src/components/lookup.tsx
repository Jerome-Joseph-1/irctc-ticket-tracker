"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import useSWR from "swr";
import { useDebounce } from "use-debounce";
import type { Place, ServiceMatch } from "@/lib/api/schemas";
import { api } from "@/lib/client/api";
import { placeName } from "@/lib/client/format";
import { providers } from "@/providers";
import { StopList } from "./schedule";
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

const field = "flex h-11 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary lg:h-10 lg:rounded-[10px]";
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
      {schedule ? (
        <section className="card flex flex-col gap-2 px-5 py-[18px]">
          <div className="flex items-baseline justify-between">
            <h3 className="text-lg font-bold">{stops.length} stops</h3>
            <span className="text-[13px] text-secondary">Arr · Dep</span>
          </div>
          <StopList stops={stops} board={board} leave={leave >= 0 ? leave : -1} />
        </section>
      ) : (
        <Note loading={isLoading} error={error} empty="This train's timetable isn't available right now." tall />
      )}
    </div>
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
export function Lookup({ desktop }: { desktop: boolean }) {
  const [mode, setMode] = useState<"train" | "between">("train");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [editing, setEditing] = useState<"from" | "to" | null>(null);
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<ServiceMatch | null>(null);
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

  const list = (
    <section aria-label="Find a train" className={`flex min-h-0 flex-col ${desktop ? "w-[320px] shrink-0 border-r border-separator xl:w-[400px]" : "flex-1"}`}>
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3 lg:px-5 lg:pt-5">
        <h1 className="text-[34px] font-extrabold tracking-tight lg:text-[28px]">Train schedules</h1>
        <div role="group" aria-label="Search by" className="grid grid-cols-2 gap-0.5 rounded-[11px] bg-[#e6e6eb] p-[3px]">
          {(["train", "between"] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setEditing(m === "between" && !from ? "from" : null);
                setText("");
              }}
              aria-pressed={m === mode}
              className={`h-9 rounded-lg text-[15px] lg:h-8 lg:text-sm ${m === mode ? "bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "font-medium"}`}
            >
              {m === "train" ? "Train number or name" : "Between stations"}
            </button>
          ))}
        </div>
        {mode === "train" ? (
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
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-link shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
            >
              <Icon d={paths.swap} size={18} width={2.2} />
            </button>
          </div>
        )}
      </div>
      <div aria-busy={busy} className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-4 transition-opacity duration-200 ${busy && active.data ? "opacity-50" : ""}`}>
        {results}
      </div>
    </section>
  );

  const detail = selected && (
    <motion.div
      key={selected.serviceNumber}
      initial={desktop ? { opacity: 0, x: 12 } : { x: "100%" }}
      animate={desktop ? { opacity: 1, x: 0 } : { x: 0 }}
      exit={desktop ? { opacity: 0 } : { x: "100%" }}
      transition={desktop ? { duration: 0.22, ease: "easeOut" } : { type: "spring", damping: 32, stiffness: 320 }}
      className={desktop ? "flex min-h-0 flex-1 flex-col" : "absolute inset-0 z-30 flex flex-col bg-grouped"}
    >
      <Timetable service={selected} from={mode === "between" ? from?.code : undefined} to={mode === "between" ? to?.code : undefined} onBack={desktop ? undefined : () => setSelected(null)} />
    </motion.div>
  );

  if (desktop)
    return (
      <div className="flex min-h-0 flex-1">
        {list}
        <section aria-label="Timetable" className="flex min-w-0 flex-1 flex-col">
          {detail || <p className="m-auto text-[15px] text-secondary">Pick a train to see all its stops.</p>}
        </section>
      </div>
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-grouped">
      {list}
      <AnimatePresence>{detail}</AnimatePresence>
    </div>
  );
}
