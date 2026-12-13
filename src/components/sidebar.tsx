"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { getMeta } from "@/lib/client/db";
import { ago, routeLabel, seatLabel } from "@/lib/client/format";
import { useBookings, useNow, useSyncStatus } from "@/lib/client/hooks";
import { instantInIndia, plusDays, todayInIndia } from "@/lib/dates";
import { Icon, type Tab, paths, tabs } from "./ui";

/** The next trip that has not left yet, from this device's store. */
function NextTripCard({ onOpen }: { onOpen: (id: string) => void }) {
  const bookings = useBookings();
  const today = todayInIndia();
  const now = useNow();
  const b = bookings?.find(
    (b) => b.travelDate && b.travelDate >= today && (!b.departureTime || instantInIndia(b.travelDate, b.departureTime).getTime() > now),
  );
  if (!b?.travelDate) return null;
  const people = b.travellers ?? [];
  const status = seatLabel(people[0]?.currentStatus ?? people[0]?.bookingStatus);
  const seat = status.split(" · ")[1] ?? status;
  const date = parseISO(b.travelDate);
  const soon = b.travelDate === today ? "Today" : b.travelDate === plusDays(today, 1) ? "Tomorrow" : null;
  return (
    <button
      onClick={() => onOpen(b.id)}
      aria-label={`Next trip: ${routeLabel(b)}, ${format(date, "EEEE d MMMM")}`}
      className="flex items-center gap-3 rounded-2xl border border-separator bg-white p-3 text-left transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_6px_16px_rgba(0,0,0,0.07)]"
    >
      <span className="flex w-11 shrink-0 flex-col items-center rounded-xl bg-brand-soft py-1.5 text-brand-text">
        <span className="text-[11px] font-semibold uppercase">{format(date, "EEE")}</span>
        <span className="text-lg leading-none! font-bold">{format(date, "d")}</span>
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm font-semibold">{routeLabel(b)}</span>
        <span className="truncate text-[13px] text-secondary tabular-nums">{[soon, b.departureTime, seat].filter(Boolean).join(" · ")}</span>
      </span>
    </button>
  );
}

const status = {
  offline: { text: "Offline", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  syncing: { text: "Syncing", className: "bg-[#e6f0fc] text-link-edge", icon: "M12 3a9 9 0 1 1-9 9" },
  "signed-out": { text: "Sign in to sync", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  error: { text: "Sync failed", className: "bg-attention-soft text-attention-text", icon: paths.offline },
};

/** Always shown on desktop: the sync state, or when the last sync finished. */
function SyncState() {
  const current = useSyncStatus();
  const last = useLiveQuery(() => getMeta<string>("lastSyncedAt"));
  const pill =
    current === "idle" || current === "synced"
      ? { text: last ? `Synced ${ago(last).toLowerCase()}` : "Not synced yet", className: "bg-brand-soft text-brand-text", icon: paths.check }
      : status[current];
  return (
    <span role="status" aria-live="polite" className={`flex h-7 w-fit items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold ${pill.className}`}>
      <span className={current === "syncing" ? "animate-spin" : ""}>
        <Icon d={pill.icon} size={14} width={2.8} />
      </span>
      {pill.text}
    </span>
  );
}

/** Desktop navigation: replaces the tab bar on wide screens. */
export function Sidebar({ tab, onTab, onAdd, onOpen }: { tab: Tab; onTab: (tab: Tab) => void; onAdd: () => void; onOpen: (id: string) => void }) {
  return (
    <aside className="flex w-[208px] shrink-0 xl:w-[248px] flex-col gap-5 border-r border-separator bg-[#f7f7f9] px-4 py-5">
      <div className="flex items-center gap-2.5 px-1">
        <span className="flex size-9 items-center justify-center rounded-[10px] bg-brand text-white">
          <Icon d={paths.trainFront} size={22} width={1.8} />
        </span>
        <span className="text-[17px] font-extrabold tracking-tight">Tickets</span>
      </div>
      <button
        onClick={onAdd}
        className="flex h-[46px] items-center justify-center gap-2 rounded-xl bg-brand text-base font-bold text-white shadow-[0_4px_0_var(--color-brand-edge)] transition-[translate,box-shadow] duration-75 active:translate-y-1 active:shadow-none"
      >
        <Icon d={paths.plus} size={18} width={2.6} />
        Add ticket
      </button>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={`flex h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] ${tab === t.id ? "bg-[#e6f0fc] font-bold text-link" : "font-medium hover:bg-[#e9e9ee]"}`}
          >
            <Icon d={t.icon} size={20} />
            {t.label}
          </button>
        ))}
      </nav>
      <span className="flex-1" />
      {tab !== "settings" && <NextTripCard onOpen={onOpen} />}
      <div className="px-1">
        <SyncState />
      </div>
    </aside>
  );
}
