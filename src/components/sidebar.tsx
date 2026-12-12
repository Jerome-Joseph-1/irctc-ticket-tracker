"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { getMeta } from "@/lib/client/db";
import { ago, routeLabel, seatLabel } from "@/lib/client/format";
import { useBookings, useNow, useSyncStatus } from "@/lib/client/hooks";
import { instantInIndia, plusDays, todayInIndia } from "@/lib/dates";
import { Icon, type Tab, paths, tabs } from "./ui";

/** "Today", "Tomorrow", "Wed 16 Dec". */
function whenLabel(date: string, today: string) {
  if (date === today) return "Today";
  if (date === plusDays(today, 1)) return "Tomorrow";
  return format(parseISO(date), "EEE d MMM");
}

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
  return (
    <button
      onClick={() => onOpen(b.id)}
      className="flex flex-col gap-1.5 rounded-[14px] border border-separator bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
    >
      <span className="text-xs font-bold tracking-wide text-brand-text uppercase">Next trip · {whenLabel(b.travelDate, today)}</span>
      <span className="text-[15px] font-bold">{routeLabel(b)}</span>
      <span className="text-[13px] text-secondary tabular-nums">
        {[format(parseISO(b.travelDate), "EEE d MMM"), b.departureTime, b.serviceNumber].filter(Boolean).join(" · ")}
      </span>
      {(seat || people.length > 1) && (
        <span className="text-[13px] text-secondary">{[seat, people.length > 1 && `${people.length} passengers`].filter(Boolean).join(" · ")}</span>
      )}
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
