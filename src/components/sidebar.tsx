"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef } from "react";
import { db, getMeta } from "@/lib/client/db";
import { ago } from "@/lib/client/format";
import { useBookings, useSyncStatus } from "@/lib/client/hooks";
import type { User } from "@/lib/client/session";
import { todayInIndia } from "@/lib/dates";
import { Icon, type Tab, paths, tabs } from "./ui";

const states = {
  offline: { text: "Offline", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  syncing: { text: "Syncing", className: "bg-[#e6f0fc] text-link-edge", icon: "M12 3a9 9 0 1 1-9 9" },
  "signed-out": { text: "Sign in to sync", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  error: { text: "Sync failed", className: "bg-attention-soft text-attention-text", icon: paths.offline },
};

/** How many upcoming tickets open with no internet, and when the last sync finished. */
function SyncState() {
  const current = useSyncStatus();
  const last = useLiveQuery(() => getMeta<string>("lastSyncedAt"));
  const today = todayInIndia();
  const offline = useLiveQuery(async () => {
    const upcoming = (await db.bookings.toArray()).filter((b) => b.document && (!b.travelDate || b.travelDate >= today));
    const saved = await db.files.bulkGet(upcoming.map((b) => b.document!.sha256));
    return { saved: saved.filter(Boolean).length, of: upcoming.length };
  }, [today]);
  const idle = current === "idle" || current === "synced";
  const state = idle ? { text: last ? `Synced ${ago(last).toLowerCase()}` : "Not synced yet", className: "bg-brand-soft text-brand-text", icon: paths.check } : states[current];
  const title = !offline?.of ? "No tickets to keep offline" : offline.saved === offline.of ? `All ${offline.of} ticket${offline.of > 1 ? "s" : ""} offline` : `${offline.saved} of ${offline.of} tickets offline`;
  return (
    <div role="status" aria-live="polite" className={`flex items-center gap-2 rounded-xl p-2.5 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)] ${state.className}`}>
      <span className={current === "syncing" ? "animate-spin" : ""}>
        <Icon d={state.icon} size={16} width={2.6} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13px] font-semibold">{title}</span>
        <span className="text-xs">{state.text}</span>
      </span>
    </div>
  );
}

/** Desktop navigation: replaces the tab bar on wide screens. ⌘K or Ctrl K focuses the search. */
export function Sidebar({ tab, user, onTab, onAdd, onSearch }: { tab: Tab; user: User; onTab: (tab: Tab) => void; onAdd: () => void; onSearch: (q: string) => void }) {
  const bookings = useBookings();
  const today = todayInIndia();
  const upcoming = bookings?.filter((b) => b.travelDate && b.travelDate >= today).length;
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const name = user.name || user.email;

  return (
    <aside className="relative z-10 flex w-[240px] shrink-0 flex-col gap-4 border-r border-black/8 bg-[#f9f9fb] px-3.5 pt-[18px] pb-3.5 shadow-[1px_0_0_rgb(255_255_255/0.8),6px_0_18px_-8px_rgb(0_0_0/0.12)]">
      <div className="flex items-center gap-2.5 px-1.5">
        <span className="flex size-8 items-center justify-center rounded-sm bg-brand text-white">
          <Icon d={paths.trainFront} size={20} width={1.8} />
        </span>
        <span className="text-base font-bold tracking-tight">Tickets</span>
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(search.current!.value.trim());
          search.current!.value = "";
          search.current!.blur();
        }}
        className="flex h-9 items-center gap-2 rounded-sm border border-black/8 bg-white px-2.5 text-secondary inset-shadow-well focus-within:border-link"
      >
        <Icon d={paths.search} size={15} width={2.4} />
        <input ref={search} aria-label="Search trips by train, station or PNR" placeholder="Search" className="min-w-0 flex-1 bg-transparent text-sm text-label outline-none" />
        <kbd className="rounded-[5px] border border-separator px-1.5 font-sans text-[11px] font-semibold">⌘K</kbd>
      </form>
      <button
        onClick={onAdd}
        className="flex h-[42px] items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-white shadow-press-green transition-[translate,box-shadow] duration-75 active:translate-y-[3px] active:shadow-none"
      >
        <Icon d={paths.plus} size={17} width={2.6} />
        Add ticket
      </button>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {tabs
          .filter((t) => t.id !== "settings")
          .map((t) => (
            <button
              key={t.id}
              onClick={() => onTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={`flex h-10 items-center gap-[11px] rounded-sm px-2.5 text-[14.5px] ${tab === t.id ? "bg-white font-semibold text-link shadow-[0_0_0_1px_rgb(0_0_0/0.05),0_1px_2px_rgb(0_0_0/0.06),0_4px_10px_-2px_rgb(0_0_0/0.12)]" : "font-medium hover:bg-[#ececf1]"}`}
            >
              <Icon d={t.icon} size={19} />
              <span className="flex-1 text-left">{t.label}</span>
              {t.id === "trips" && !!upcoming && <span className="text-xs font-semibold text-secondary">{upcoming}</span>}
            </button>
          ))}
      </nav>
      <span className="flex-1" />
      <SyncState />
      <nav aria-label="Account" className="contents">
        <button
          onClick={() => onTab("settings")}
          aria-label="Settings"
          title={name}
          aria-current={tab === "settings" ? "page" : undefined}
          className={`flex items-center gap-2.5 rounded-sm p-1.5 text-left ${tab === "settings" ? "bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.05),0_1px_2px_rgb(0_0_0/0.06)]" : "hover:bg-[#ececf1]"}`}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{name.slice(0, 1).toUpperCase()}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="text-xs text-secondary">Settings</span>
          </span>
          <Icon d={paths.settings} size={18} stroke="var(--color-secondary)" />
        </button>
      </nav>
    </aside>
  );
}
