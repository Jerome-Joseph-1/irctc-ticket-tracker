"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, type LocalBooking } from "@/lib/client/db";
import { pnrLabel, routeLabel } from "@/lib/client/format";
import { useBookings, useDesktop, useSyncStatus } from "@/lib/client/hooks";
import { todayInIndia } from "@/lib/dates";
import { matches } from "./trips";
import { Icon, paths } from "./ui";

/** Past trips, newest first. Their PDFs have left the phone, so they open only online. */
export function Archive({ onOpen }: { onOpen: (id: string) => void }) {
  const bookings = useBookings();
  const today = todayInIndia();
  const offline = useSyncStatus() === "offline";
  const [q, setQ] = useState("");
  const onPhone = useLiveQuery(async () => new Set((await db.files.toCollection().primaryKeys()) as string[]), []);

  const past = (bookings ?? []).filter((b) => b.travelDate && b.travelDate < today && matches(b, q.trim())).reverse();
  const groups: { title: string; items: LocalBooking[] }[] = [];
  for (const b of past) {
    const date = parseISO(b.travelDate!);
    const title = format(date, date.getFullYear() === parseISO(today).getFullYear() ? "MMMM" : "MMMM yyyy");
    if (groups.at(-1)?.title === title) groups.at(-1)!.items.push(b);
    else groups.push({ title, items: [b] });
  }
  const needsNetwork = past.some((b) => b.document && !onPhone?.has(b.document.sha256));
  const desktop = useDesktop();
  const searchBox = (
    <label className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary lg:h-10 lg:w-[340px] lg:rounded-[10px]">
      <Icon d={paths.search} size={desktop ? 16 : 18} width={2.4} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search past trips"
        placeholder={desktop ? "Search trains, stations, PNR" : "Search"}
        className="h-10 min-w-0 flex-1 bg-transparent text-[17px] text-label outline-none lg:text-[15px]"
      />
    </label>
  );
  const offlineNote = offline && needsNetwork && (
    <p className="flex items-center gap-2.5 rounded-[14px] bg-attention-soft px-4 py-3.5 text-[15px] leading-snug text-attention-text lg:py-3">
      <span className="hidden lg:block">
        <Icon d={paths.offline} size={18} width={2.4} />
      </span>
      You&apos;re offline. Connect to the internet to open {desktop ? "tickets marked Online only" : "these tickets"}.
    </p>
  );
  const emptyText = bookings && !groups.length && <p className="py-8 text-center text-[17px] text-secondary">{q ? "No trips found" : "No past trips yet"}</p>;

  if (desktop) {
    const columns = "grid grid-cols-[88px_minmax(0,1fr)_64px_48px_112px_88px_16px] items-center gap-3 px-5 xl:grid-cols-[120px_minmax(0,2fr)_100px_80px_150px_130px_24px]";
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex max-w-[1156px] flex-wrap items-center gap-4 px-7 pt-5 pb-4">
          <h1 className="flex-1 text-[28px] font-extrabold tracking-tight">Archive</h1>
          {searchBox}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7">
          <div className="flex max-w-[1100px] flex-col gap-4">
            {offlineNote}
            {!!groups.length && (
              <div className="overflow-hidden rounded-2xl border border-separator bg-white">
                <div className={`${columns} border-b border-separator py-3 text-xs font-bold tracking-wide text-secondary uppercase`}>
                  <span>Date</span>
                  <span>Route</span>
                  <span>Train</span>
                  <span>Class</span>
                  <span>PNR</span>
                  <span>PDF</span>
                  <span />
                </div>
                {groups.map((group) => (
                  <section key={group.title}>
                    <h2 className="border-b border-separator bg-[#fafafb] px-5 pt-[18px] pb-2 text-[13px] font-bold tracking-wide text-secondary uppercase">{group.title}</h2>
                    {group.items.map((b) => (
                      <button key={b.id} onClick={() => onOpen(b.id)} className={`${columns} min-h-14 w-full border-b border-separator text-left text-[15px] last:border-b-0 hover:bg-[#f7f7fa]`}>
                        <span>
                          <span className="font-bold">{format(parseISO(b.travelDate!), "d MMM")}</span> <span className="text-secondary">{format(parseISO(b.travelDate!), "EEE")}</span>
                        </span>
                        <span className="truncate font-semibold">{routeLabel(b)}</span>
                        <span>{b.serviceNumber ?? "—"}</span>
                        <span>{b.travelClass ?? "—"}</span>
                        <span className="text-secondary tabular-nums">{b.reference ? pnrLabel(b.reference) : "—"}</span>
                        {!b.document ? (
                          <span className="text-secondary">None</span>
                        ) : onPhone?.has(b.document.sha256) ? (
                          <span className="flex items-center gap-1.5 font-semibold text-link">
                            <Icon d={paths.pdf} size={16} />
                            Saved
                          </span>
                        ) : (
                          <span className="text-secondary">Online only</span>
                        )}
                        <Icon d={paths.chevron} size={16} stroke="#c4c4c7" width={2.4} />
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            )}
            {emptyText}
            <p className="text-sm text-secondary">Old tickets stay here for one year.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain bg-grouped px-5 pt-[max(env(safe-area-inset-top),56px)] pb-5">
      <h1 className="text-[34px] font-bold tracking-tight">Archive</h1>
      {searchBox}
      {offlineNote}
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-2">
          <h2 className="text-[22px] font-bold">{group.title}</h2>
          <div className="rounded-[14px] bg-white px-4">
            {group.items.map((b, i) => (
              <button key={b.id} onClick={() => onOpen(b.id)} className="flex min-h-16 w-full items-center gap-3.5 text-left">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-separator">
                  <Icon d={paths.train} size={22} stroke="var(--color-secondary)" />
                </span>
                <span
                  className={`flex min-w-0 flex-1 items-center gap-3 self-stretch ${i < group.items.length - 1 ? "border-b-[0.5px] border-separator" : ""}`}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[17px]">{routeLabel(b)}</span>
                    <span className="text-[15px] text-secondary">
                      {[format(parseISO(b.travelDate!), "d MMM"), b.serviceNumber].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Icon d={paths.chevron} size={16} stroke="#c4c4c7" width={2.4} />
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {emptyText}
      <p className="text-center text-[15px] leading-snug text-secondary">Old tickets stay here for one year.</p>
    </div>
  );
}
