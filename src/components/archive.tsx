"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, type LocalBooking } from "@/lib/client/db";
import { routeLabel } from "@/lib/client/format";
import { useBookings, useSyncStatus } from "@/lib/client/hooks";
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain bg-grouped px-5 pt-[max(env(safe-area-inset-top),56px)] pb-5">
      <h1 className="text-[34px] font-bold tracking-tight">Archive</h1>
      <label className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary">
        <Icon d={paths.search} size={18} width={2.4} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search past trips"
          placeholder="Search"
          className="h-10 min-w-0 flex-1 bg-transparent text-[17px] text-label outline-none"
        />
      </label>
      {offline && needsNetwork && (
        <p className="rounded-[14px] bg-attention-soft px-4 py-3.5 text-[15px] leading-snug text-attention-text">
          You&apos;re offline. Connect to the internet to open these tickets.
        </p>
      )}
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
      {bookings && !groups.length && <p className="py-8 text-center text-[17px] text-secondary">{q ? "No trips found" : "No past trips yet"}</p>}
      <p className="text-center text-[15px] leading-snug text-secondary">Old tickets stay here for one year.</p>
    </div>
  );
}
