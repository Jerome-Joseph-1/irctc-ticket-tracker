"use client";

import { differenceInMinutes, format, isToday, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, getMeta } from "@/lib/client/db";
import { sizeLabel } from "@/lib/client/format";
import { useSyncStatus } from "@/lib/client/hooks";
import { type User, signOut } from "@/lib/client/session";
import { downloadAgain, requestSync, updateSchedules } from "@/lib/client/sync";
import { ActionButton, Card, Confirm, Icon, SectionTitle, Spinner, paths } from "./ui";

/** "Just now", "2 min ago", "3 h ago", "10 Dec". */
function ago(iso: string) {
  const at = parseISO(iso);
  const minutes = differenceInMinutes(new Date(), at);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  return isToday(at) ? `${Math.floor(minutes / 60)} h ago` : format(at, "d MMM");
}

const row = "flex min-h-[52px] items-center gap-3 border-b-[0.5px] border-separator last:border-b-0";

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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-grouped px-5 pt-[max(env(safe-area-inset-top),56px)] pb-8">
      <div className="flex flex-col gap-7">
        <h1 className="text-[34px] font-bold tracking-tight">Settings</h1>

        <Card className="flex items-center gap-3.5 px-4 py-3.5">
          <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-[19px] font-bold text-white">
            {initials}
          </span>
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
                {status === "syncing" ? "Syncing" : info?.lastSynced ? ago(info.lastSynced) : "Never"}
              </span>
            </div>
            <div className={row}>
              <span className="flex-1 text-[17px]">Waiting to upload</span>
              <span className="text-[17px] text-secondary">{info?.pending ? `${info.pending} change${info.pending > 1 ? "s" : ""}` : "Nothing"}</span>
            </div>
            <ActionRow label="Sync now" onRun={requestSync} />
          </Card>
          {(status === "error" || status === "signed-out") && (
            <span className="px-4 text-[13px] text-attention-text">
              {status === "signed-out" ? "Sign in again to sync. Your changes are kept on this phone." : "The last sync failed. Your changes are kept and will be sent later."}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <SectionTitle>On this phone</SectionTitle>
          <Card className="px-4">
            <div className={row}>
              <span className="flex-1 text-[17px]">Tickets saved offline</span>
              <span className="text-[17px] text-secondary">{info ? (info.files ? `${info.files} PDF${info.files === 1 ? "" : "s"} · ${sizeLabel(info.bytes)}` : "None") : ""}</span>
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
              <span className="text-[17px] text-secondary">{info?.timetablesCheckedAt ? ago(new Date(info.timetablesCheckedAt).toISOString()) : "Never"}</span>
            </div>
            <ActionRow label="Update timetables" onRun={updateSchedules} />
          </Card>
          <span className="px-4 text-[13px] text-secondary">Timetables of your upcoming trains are checked once a day.</span>
        </div>

        <div className="flex flex-col gap-2">
          <Card className="px-4">
            {askSignOut ? (
              <div className="py-4">
                <Confirm
                  title="Sign out?"
                  text={info?.pending ? `${info.pending} change${info.pending > 1 ? "s have" : " has"} not been uploaded yet and will be lost.` : "Tickets are removed from this phone. They stay in your account."}
                  action="Sign out"
                  onKeep={() => setAskSignOut(false)}
                  onConfirm={async () => {
                    await signOut();
                    onSignedOut();
                  }}
                />
              </div>
            ) : (
              <ActionButton
                onClick={async () => {
                  if (info?.pending) return setAskSignOut(true);
                  await signOut();
                  onSignedOut();
                }}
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
