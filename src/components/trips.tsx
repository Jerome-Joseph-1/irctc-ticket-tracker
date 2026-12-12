"use client";

import { format, parseISO } from "date-fns";
import { motion, useMotionValue, useTransform } from "motion/react";
import { useRef, useState } from "react";
import type { LocalBooking } from "@/lib/client/db";
import { placeName, routeLabel } from "@/lib/client/format";
import { useBookings } from "@/lib/client/hooks";
import { requestSync } from "@/lib/client/sync";
import { todayInIndia } from "@/lib/dates";
import { tone } from "./calendar";
import { Icon, SyncPill, paths } from "./ui";

const PULL = 70;

function matches(booking: LocalBooking, q: string) {
  if (!q) return true;
  const text = [booking.serviceNumber, booking.serviceName, booking.reference, booking.origin?.code, booking.destination?.code, placeName(booking.origin), placeName(booking.boardingAt), placeName(booking.destination)]
    .join(" ")
    .toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** Upcoming first (soonest at the top), then tickets without a date, then past trips (latest first). */
export function Trips({ onOpen }: { onOpen: (id: string) => void }) {
  const bookings = useBookings();
  const today = todayInIndia();
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const pull = useMotionValue(0);
  const spin = useTransform(pull, [0, PULL], [0, 360]);
  const start = useRef<number | null>(null);

  const found = (bookings ?? []).filter((b) => matches(b, q.trim()));
  const sections = [
    { title: "Needs a date", items: found.filter((b) => !b.travelDate) },
    { title: "Upcoming", items: found.filter((b) => b.travelDate && b.travelDate >= today) },
    { title: "Past", items: found.filter((b) => b.travelDate && b.travelDate < today).reverse() },
  ].filter((s) => s.items.length);

  const onTouchStart = (e: React.TouchEvent) => {
    start.current = list.current?.scrollTop === 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (start.current !== null) pull.set(Math.min(PULL * 1.4, Math.max(0, (e.touches[0].clientY - start.current) / 2)));
  };
  const onTouchEnd = () => {
    if (pull.get() >= PULL) requestSync();
    start.current = null;
    pull.set(0);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-grouped">
      <div className="flex flex-col gap-3.5 px-5 pt-[max(env(safe-area-inset-top),44px)] pb-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[34px] font-bold tracking-tight">Trips</h1>
          <SyncPill />
        </div>
        <label className="flex h-11 items-center gap-2 rounded-xl bg-[#e3e3e8] px-3 text-secondary">
          <Icon d={paths.search} size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search by train, station or PNR"
            placeholder="Train, station or PNR"
            className="h-10 min-w-0 flex-1 bg-transparent text-[17px] text-label outline-none"
          />
        </label>
      </div>

      <motion.div style={{ height: pull }} className="flex shrink-0 items-center justify-center overflow-hidden text-secondary">
        <motion.span style={{ rotate: spin }}>
          <Icon d="M12 3a9 9 0 1 1-9 9" size={20} width={2.6} />
        </motion.span>
      </motion.div>

      <div ref={list} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 pt-1 pb-6">
        {sections.map((section) => (
          <section key={section.title} className="flex flex-col gap-2">
            <h2 className="pt-3 pb-1 text-[22px] font-bold">{section.title}</h2>
            {section.items.map((b) => {
              const t = tone(b, today);
              const date = b.travelDate && parseISO(b.travelDate);
              return (
                <motion.button
                  key={b.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  onClick={() => onOpen(b.id)}
                  className="flex items-center gap-3.5 rounded-[14px] bg-white px-4 py-3 text-left"
                >
                  <span className="flex w-11 shrink-0 flex-col items-center">
                    <span className="text-[13px] text-secondary">{date ? format(date, "MMM") : "—"}</span>
                    <span className={`text-[22px] font-bold ${b.travelDate === today ? "text-today" : ""}`}>{date ? format(date, "d") : "?"}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={`truncate text-[17px] font-semibold ${section.title === "Past" ? "text-secondary" : ""}`}>{routeLabel(b)}</span>
                    <span className="text-[15px] text-secondary tabular-nums">
                      {[b.serviceNumber, b.departureTime, date && b.travelDate!.slice(0, 4) !== today.slice(0, 4) ? format(date, "yyyy") : null].filter(Boolean).join(" · ") || "No details yet"}
                    </span>
                  </span>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.dot }} />
                </motion.button>
              );
            })}
          </section>
        ))}
        {bookings && !sections.length && (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="text-xl font-bold">{q ? "No trips found" : "No trips yet"}</span>
            {q && (
              <button onClick={() => setQ("")} className="h-11 px-4 text-[17px] text-link">
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
