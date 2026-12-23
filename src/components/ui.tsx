"use client";

import { AnimatePresence, motion } from "motion/react";
import { type ComponentProps, type MouseEvent, type ReactNode, useState } from "react";
import { useSyncStatus } from "@/lib/client/hooks";
import { syncStatus } from "@/lib/client/sync";

const tones = {
  green: "bg-brand text-white shadow-[0_4px_0_var(--color-brand-edge)]",
  blue: "bg-link text-white shadow-[0_4px_0_var(--color-link-edge)]",
};

const spinner = "M12 3a9 9 0 1 1-9 9";

export const Spinner = ({ size = 22 }: { size?: number }) => (
  <span className="animate-spin" aria-hidden>
    <Icon d={spinner} size={size} width={2.8} />
  </span>
);

type Action = (event: MouseEvent<HTMLButtonElement>) => unknown;

/** Runs a click handler once at a time: further taps are ignored until its promise settles. */
export function useAction(action: Action | undefined) {
  const [busy, setBusy] = useState(false);
  const run = async (event: MouseEvent<HTMLButtonElement>) => {
    if (busy || !action) return;
    setBusy(true);
    try {
      await action(event);
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

/** A button that shows a spinner and ignores taps while its click handler runs. */
export function ActionButton({ onClick, children, disabled, ...props }: Omit<ComponentProps<"button">, "onClick"> & { onClick?: Action }) {
  const [busy, run] = useAction(onClick);
  return (
    <button {...props} onClick={run} disabled={disabled || busy} aria-busy={busy}>
      {busy ? <Spinner /> : children}
    </button>
  );
}

/** The big chunky button from the board. */
export function BigButton({ tone = "green", className = "", ...props }: ComponentProps<typeof ActionButton> & { tone?: keyof typeof tones }) {
  return (
    <ActionButton
      className={`flex h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl text-[19px] font-bold transition-[translate,box-shadow] duration-75 active:translate-y-1 active:shadow-none disabled:opacity-60 ${tones[tone]} ${className}`}
      {...props}
    />
  );
}

export function Icon({ d, size = 24, stroke = "currentColor", width = 2 }: { d: string; size?: number; stroke?: string; width?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export const paths = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 6l6 6-6 6",
  check: "M5 12l5 5L20 7",
  pdf: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
  upload: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 17v-6M9 14l3-3 3 3",
  train: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM5 11h14M9 21l-2-4M15 21l2-4",
  /** The train with headlights: the app icon, on the sign-in page and splash. */
  trainFront:
    "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM5 11h14M9 21l-2-4M15 21l2-4M9 13.2a.8.8 0 1 1 0 1.6a.8.8 0 1 1 0-1.6zM15 13.2a.8.8 0 1 1 0 1.6a.8.8 0 1 1 0-1.6z",
  calendar: "M6 5h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3 10h18M8 3v4M16 3v4",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  offline: "M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M3 3l18 18",
  archive: "M4.5 4h15A1.5 1.5 0 0 1 21 5.5v2A1.5 1.5 0 0 1 19.5 9h-15A1.5 1.5 0 0 1 3 7.5v-2A1.5 1.5 0 0 1 4.5 4zM5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2",
  map: "M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20",
  swap: "M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
};

const pills = {
  offline: { text: "Offline", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  syncing: { text: "Syncing", className: "bg-[#e6f0fc] text-link-edge", icon: spinner },
  synced: { text: "Up to date", className: "bg-brand-soft text-brand-text", icon: paths.check },
  "signed-out": { text: "Sign in to sync", className: "bg-attention-soft text-attention-text", icon: paths.offline },
  error: { text: "Sync failed", className: "bg-attention-soft text-attention-text", icon: paths.offline },
};

const arrivedText = (n: number) => `Synced · ${n} new ticket${n > 1 ? "s" : ""}`;

/** Offline, Syncing, Up to date. The last one hides 1.5 s after a sync ends. */
export function SyncPill() {
  const status = useSyncStatus();
  const pill = status === "idle" ? null : pills[status];
  const text = status === "synced" && syncStatus.arrived() ? arrivedText(syncStatus.arrived()) : pill?.text;
  return (
    <div role="status" aria-live="polite" className="h-7">
      <AnimatePresence mode="wait">
        {pill && (
          <motion.span
            key={status}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }}
            className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap ${pill.className}`}
          >
            <span className={status === "syncing" ? "animate-spin" : ""}>
              <Icon d={pill.icon} size={14} width={2.8} />
            </span>
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A grouped white card. */
export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-2xl bg-white ${className}`}>{children}</div>
);

/** Settings-style section heading. */
export const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="px-4 text-[13px] tracking-wide text-secondary uppercase">{children}</h2>
);

export type Tab = "calendar" | "trips" | "schedules" | "archive" | "settings";

export const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: "calendar", label: "Calendar", icon: paths.calendar },
  { id: "trips", label: "Trips", icon: paths.list },
  { id: "schedules", label: "Schedules", icon: paths.clock },
  { id: "archive", label: "Archive", icon: paths.archive },
  { id: "settings", label: "Settings", icon: paths.settings },
];

export function TabBar({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  return (
    <nav className="tab-bar grid shrink-0 grid-cols-5 border-t-[0.5px] border-[#c6c6c8] bg-[#f9f9f9]/95 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onTab(t.id)}
          aria-current={tab === t.id ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 pt-2 text-[10px] font-semibold ${tab === t.id ? "text-link" : "text-secondary hover:text-link"}`}
        >
          <Icon d={t.icon} size={26} />
          {t.label}
        </button>
      ))}
    </nav>
  );
}

/** Sheet header: Cancel on the left, title in the middle. */
export function SheetHeader({ title, onCancel }: { title: string; onCancel: () => void }) {
  return (
    <div className="grid grid-cols-[80px_1fr_80px] items-center px-3 pt-1">
      <button onClick={onCancel} className="h-11 pl-2 text-left text-[17px] text-link">
        Cancel
      </button>
      <h1 className="text-center text-[17px] font-semibold">{title}</h1>
    </div>
  );
}

/** Two buttons to confirm a destructive action. */
export function Confirm({ text, title, action, onKeep, onConfirm }: { text: string; title?: string; action: string; onKeep: () => void; onConfirm: () => unknown }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3">
      {title && <span className="text-[17px] font-semibold">{title}</span>}
      <span className="text-[15px] text-secondary">{text}</span>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={onKeep} className="h-12 rounded-xl bg-grouped text-[17px] font-semibold">
          Keep
        </button>
        <ActionButton onClick={onConfirm} className="flex h-12 items-center justify-center rounded-xl bg-danger text-[17px] font-semibold text-white">
          {action}
        </ActionButton>
      </div>
    </motion.div>
  );
}

/** A full-screen message with an action, for when the app cannot go on. */
export function Message({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col justify-end gap-8 bg-grouped px-6 pt-20 pb-12">
      <div className="flex flex-1 flex-col justify-center gap-3 text-center">
        <h1 className="text-[28px] font-bold tracking-tight">{title}</h1>
        <p className="text-[17px] leading-snug text-secondary">{text}</p>
      </div>
      {children}
    </main>
  );
}

/** The sign-in look with a spinner: shown while the app starts, so sign-in flows straight into it. */
export function Splash() {
  return (
    <main role="status" aria-label="Loading" className="flex flex-1 flex-col items-center justify-center gap-8 bg-brand text-white">
      <div className="flex size-[200px] items-center justify-center rounded-full bg-white/15">
        <Icon d={paths.trainFront} size={112} width={1.6} />
      </div>
      <Spinner size={28} />
    </main>
  );
}
