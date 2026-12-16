"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { toast } from "sonner";
import { LEAD_HOURS, type LeadHours } from "@/lib/api/schemas";
import { db, getMeta } from "@/lib/client/db";
import { ago, sizeLabel } from "@/lib/client/format";
import { useDesktop, useSyncStatus } from "@/lib/client/hooks";
import { type User, signOut } from "@/lib/client/session";
import { canRemind, disableReminders, enableReminders } from "@/lib/client/platform";
import { downloadAgain, requestSync, updateSchedules } from "@/lib/client/sync";
import { ActionButton, Card, Confirm, Icon, SectionTitle, Spinner, paths } from "./ui";
import type { ReactNode } from "react";

const row = "flex min-h-[52px] items-center gap-3 border-b-[0.5px] border-separator last:border-b-0";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5 card p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Pair({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-[15px]">
      <span>{label}</span>
      <span className="text-secondary">{value}</span>
    </div>
  );
}

const panelButton = "flex h-10 items-center gap-2 self-start rounded-xl bg-grouped px-4 text-[15px] font-semibold text-link disabled:opacity-60";

function ActionRow({ label, onRun }: { label: string; onRun: () => Promise<unknown> }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const run = async () => {
    setState("busy");
    await onRun();
    setState("done");
    setTimeout(() => setState("idle"), 1500);
  };
  return (
    <button onClick={run} disabled={state === "busy"} className={`${row} w-full text-left text-[17px] text-link`}>
      <span className="flex-1">{label}</span>
      {state === "busy" && (
        <span className="text-link">
          <Spinner size={18} />
        </span>
      )}
      {state === "done" && <Icon d={paths.check} size={18} stroke="var(--color-brand)" width={3} />}
    </button>
  );
}

function Reminders({ desktop }: { desktop: boolean }) {
  const stored = useLiveQuery(() => getMeta<LeadHours[] | LeadHours | null>("reminders"));
  const lead = stored ? [stored].flat() : null;
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(() => typeof Notification !== "undefined" && Notification.permission === "denied");
  const supported = canRemind();
  const iPhoneBrowser = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent) && !matchMedia("(display-mode: standalone)").matches;

  const change = async (next: LeadHours[] | null) => {
    setBusy(true);
    try {
      if (next === null) await disableReminders();
      else setDenied(!(await enableReminders(next)));
    } catch {
      toast("Couldn't change reminders. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const note = !supported
    ? iPhoneBrowser
      ? "On iPhone, add the app to the Home Screen first: Share, then Add to Home Screen."
      : "This browser can't show reminders."
    : denied
      ? `Notifications are off for this app. Turn them on in your ${desktop ? "browser" : "phone"}'s settings, then try again.`
      : desktop
        ? "A notification on this computer before each train leaves."
        : "A notification before each train, with the train number, time and station.";

  const toggle = (
    <>
      <input
        id="remind"
        type="checkbox"
        role="switch"
        checked={Boolean(lead)}
        disabled={!supported || busy}
        onChange={(e) => change(e.target.checked ? (lead ?? [3]) : null)}
        className="peer sr-only"
      />
      <span aria-hidden className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-separator transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-link after:absolute after:top-0.5 after:left-0.5 after:size-[27px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
    </>
  );
  const leads = (
    <span role="group" aria-label="Before departure" className="flex flex-wrap gap-2">
      {LEAD_HOURS.map((h) => {
        const on = Boolean(lead?.includes(h));
        return (
          <button
            key={h}
            // The last lead time stays: the switch turns reminders off.
            disabled={busy || (on && lead!.length === 1)}
            onClick={() => change(on ? lead!.filter((x) => x !== h) : LEAD_HOURS.filter((x) => x === h || lead?.includes(x)))}
            aria-pressed={on}
            className={`h-8 min-w-12 rounded-full px-3 text-sm font-semibold transition-colors ${on ? "bg-brand text-white" : "bg-grouped text-secondary"}`}
          >
            {h} h
          </button>
        );
      })}
    </span>
  );

  if (desktop)
    return (
      <Panel title="Reminders">
        <label className={`flex items-center justify-between gap-3 text-[15px] ${supported ? "cursor-pointer" : "opacity-50"}`}>
          <span className="flex-1">Remind me before a train</span>
          {busy && (
            <span className="text-secondary">
              <Spinner size={18} />
            </span>
          )}
          {toggle}
        </label>
        {lead && (
          <div className="flex flex-col gap-2 text-[15px]">
            <span>How early (pick one or more)</span>
            {leads}
          </div>
        )}
        <span className="text-[13px] leading-snug text-secondary lg:leading-[1.4]!">{note}</span>
      </Panel>
    );

  return (
    <div className="flex flex-col gap-2">
      <SectionTitle>Reminders</SectionTitle>
      <Card className="px-4">
        <label className={`${row} ${supported ? "cursor-pointer" : "opacity-50"}`}>
          <span className="flex-1 text-[17px]">Trip reminders</span>
          {busy && (
            <span className="text-secondary">
              <Spinner size={18} />
            </span>
          )}
          {toggle}
        </label>
        {lead && (
          <div className="flex flex-col gap-2.5 border-b-[0.5px] border-separator py-3 last:border-b-0">
            <span className="text-[17px]">Before departure (pick one or more)</span>
            {leads}
          </div>
        )}
      </Card>
      <span className="px-4 text-[13px] text-secondary">{note}</span>
    </div>
  );
}

export function Settings({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const status = useSyncStatus();
  const [askSignOut, setAskSignOut] = useState(false);
  const info = useLiveQuery(async () => {
    const files = await db.files.toArray();
    return {
      lastSynced: await getMeta<string>("lastSyncedAt"),
      pending: await db.outbox.count(),
      files: files.length,
      bytes: files.reduce((sum, f) => sum + f.blob.size, 0),
      timetables: await db.schedules.count(),
      timetablesCheckedAt: await getMeta<number>("schedulesCheckedAt"),
    };
  });
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const desktop = useDesktop();
  const leave = async () => {
    await signOut();
    onSignedOut();
  };
  const signOutNow = () => (info?.pending ? setAskSignOut(true) : leave());
  const confirmSignOut = (
    <Confirm
      title="Sign out?"
      text={info?.pending ? `${info.pending} change${info.pending > 1 ? "s have" : " has"} not been uploaded yet and will be lost.` : `Tickets are removed from this ${desktop ? "computer" : "phone"}. They stay in your account.`}
      action="Sign out"
      onKeep={() => setAskSignOut(false)}
      onConfirm={leave}
    />
  );
  const lastSynced = status === "syncing" ? "Syncing" : info?.lastSynced ? ago(info.lastSynced) : "Never";
  const pending = info?.pending ? `${info.pending} change${info.pending > 1 ? "s" : ""}` : "Nothing";
  const saved = info ? (info.files ? `${info.files} PDF${info.files === 1 ? "" : "s"} · ${sizeLabel(info.bytes)}` : "None") : "";
  const timetablesChecked = info?.timetablesCheckedAt ? ago(new Date(info.timetablesCheckedAt).toISOString()) : "Never";
  const syncProblem = (status === "error" || status === "signed-out") && (
    <span className="text-[13px] text-attention-text max-lg:px-4">
      {status === "signed-out" ? `Sign in again to sync. Your changes are kept on this ${desktop ? "computer" : "phone"}.` : "The last sync failed. Your changes are kept and will be sent later."}
    </span>
  );
  const avatar = (
    <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-[19px] font-bold text-white lg:size-14 lg:text-xl lg:font-extrabold">
      {initials}
    </span>
  );

  if (desktop)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="px-7 pt-5 pb-4">
          <h1 className="text-[28px] font-extrabold tracking-tight">Settings</h1>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7">
          <div className="flex flex-col gap-5">
            <section className="flex items-center gap-4 card p-5">
              {avatar}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-lg font-bold">{user.name}</span>
                <span className="truncate text-[15px] text-secondary">{user.email}</span>
              </span>
              {askSignOut ? (
                <div className="w-80">{confirmSignOut}</div>
              ) : (
                <span className="flex flex-col items-end gap-1">
                  <ActionButton onClick={signOutNow} className="h-10 rounded-xl bg-[#fdecec] px-4 text-[15px] font-semibold text-danger">
                    Sign out
                  </ActionButton>
                  <span className="text-xs text-secondary">Removes tickets from this computer. They stay in your account.</span>
                </span>
              )}
            </section>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] items-start gap-5">
              <div className="flex flex-col gap-5">
                <Panel title="Sync">
                  <Pair label="Last synced" value={lastSynced} />
                  <Pair label="Waiting to upload" value={pending} />
                  <ActionButton
                    onClick={requestSync}
                    className="flex h-[42px] items-center self-start rounded-xl bg-link px-[18px] text-[15px] font-bold text-white shadow-[0_4px_0_#0a5bb5] transition-[translate,box-shadow] duration-75 active:translate-y-1 active:shadow-none disabled:opacity-60"
                  >
                    Sync now
                  </ActionButton>
                  {syncProblem}
                </Panel>
                <Reminders desktop />
              </div>
              <Panel title="On this computer">
                <Pair label="Tickets saved offline" value={saved} />
                <ActionButton onClick={downloadAgain} className={panelButton}>
                  Download upcoming tickets again
                </ActionButton>
                <div className="h-px bg-separator" />
                <Pair label="Trains saved offline" value={info ? info.timetables : ""} />
                <Pair label="Timetables checked" value={timetablesChecked} />
                <ActionButton onClick={updateSchedules} className={panelButton}>
                  Update timetables
                </ActionButton>
                <span className="text-[13px] leading-snug text-secondary lg:leading-[1.4]!">Use these if a ticket or timetable looks wrong or won&apos;t open.</span>
              </Panel>
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-grouped px-5 pt-[max(env(safe-area-inset-top),56px)] pb-8">
      <div className="flex flex-col gap-7">
        <h1 className="text-[34px] font-bold tracking-tight">Settings</h1>

        <Card className="flex items-center gap-3.5 px-4 py-3.5">
          {avatar}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[17px] font-semibold">{user.name}</span>
            <span className="truncate text-[15px] text-secondary">{user.email}</span>
          </span>
        </Card>

        <div className="flex flex-col gap-2">
          <SectionTitle>Sync</SectionTitle>
          <Card className="px-4">
            <div className={row}>
              <span className="flex-1 text-[17px]">Last synced</span>
              <span className="text-[17px] text-secondary">
                {lastSynced}
              </span>
            </div>
            <div className={row}>
              <span className="flex-1 text-[17px]">Waiting to upload</span>
              <span className="text-[17px] text-secondary">{pending}</span>
            </div>
            <ActionRow label="Sync now" onRun={requestSync} />
          </Card>
          {syncProblem}
        </div>

        <Reminders desktop={false} />

        <div className="flex flex-col gap-2">
          <SectionTitle>On this phone</SectionTitle>
          <Card className="px-4">
            <div className={row}>
              <span className="flex-1 text-[17px]">Tickets saved offline</span>
              <span className="text-[17px] text-secondary">{saved}</span>
            </div>
            <ActionRow label="Download upcoming tickets again" onRun={downloadAgain} />
          </Card>
          <span className="px-4 text-[13px] text-secondary">Use this if a ticket looks wrong or won&apos;t open.</span>
        </div>

        <div className="flex flex-col gap-2">
          <SectionTitle>Timetables</SectionTitle>
          <Card className="px-4">
            <div className={row}>
              <span className="flex-1 text-[17px]">Trains saved offline</span>
              <span className="text-[17px] text-secondary">{info ? info.timetables : ""}</span>
            </div>
            <div className={row}>
              <span className="flex-1 text-[17px]">Last checked</span>
              <span className="text-[17px] text-secondary">{timetablesChecked}</span>
            </div>
            <ActionRow label="Update timetables" onRun={updateSchedules} />
          </Card>
          <span className="px-4 text-[13px] text-secondary">Timetables of your upcoming trains are checked once a day.</span>
        </div>

        <div className="flex flex-col gap-2">
          <Card className="px-4">
            {askSignOut ? (
              <div className="py-4">
                {confirmSignOut}
              </div>
            ) : (
              <ActionButton
                onClick={signOutNow}
                className={`${row} w-full text-left text-[17px] text-danger`}
              >
                Sign out
              </ActionButton>
            )}
          </Card>
          <span className="px-4 text-[13px] text-secondary">Signing out removes tickets from this phone. They stay in your account.</span>
        </div>
      </div>
    </div>
  );
}
