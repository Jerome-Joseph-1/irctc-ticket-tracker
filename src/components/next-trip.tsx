"use client";

import { useEffect, useState } from "react";
import { placeName } from "@/lib/client/format";
import { useBookings } from "@/lib/client/hooks";
import { instantInIndia } from "@/lib/dates";
import { Icon, paths } from "./ui";

const HOUR = 60 * 60 * 1000;

/** "in 3 h 20 min", "in 40 min", "now". */
function leavesIn(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes <= 0) return "now";
  const h = Math.floor(minutes / 60);
  return `in ${h ? `${h} h ` : ""}${minutes % 60 ? `${minutes % 60} min` : ""}`.trim();
}

/** A trip leaving within 12 hours, from this device's store, so it shows without a network. */
export function NextTrip({ onOpen }: { onOpen: (id: string) => void }) {
  const bookings = useBookings();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const trip = bookings
    ?.map((b) => ({ b, at: b.travelDate && b.departureTime ? instantInIndia(b.travelDate, b.departureTime).getTime() : NaN }))
    .find(({ at }) => at > now - 15 * 60_000 && at - now < 12 * HOUR);
  if (!trip) return null;
  const { b, at } = trip;

  return (
    <button
      onClick={() => onOpen(b.id)}
      className="mx-3 mb-2 flex shrink-0 items-center gap-3 rounded-[14px] border-[0.5px] border-separator bg-white px-3 py-2.5 text-left shadow-[0_2px_12px_rgba(0,0,0,0.08)]"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-text">
        <Icon d={paths.train} size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold">
          {b.serviceNumber ? `Train ${b.serviceNumber}` : "Your train"} <span className="text-brand-text">leaves {leavesIn(at - now)}</span>
        </span>
        <span className="truncate text-[13px] text-secondary">
          {b.departureTime} from {placeName(b.boardingAt ?? b.origin)}
        </span>
      </span>
      <span className="text-secondary">
        <Icon d={paths.chevron} size={18} />
      </span>
    </button>
  );
}
