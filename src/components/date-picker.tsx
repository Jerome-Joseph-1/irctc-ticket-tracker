"use client";

import { DayPicker } from "@daypicker/react";
import "@daypicker/react/style.css";
import { format, getDaysInMonth, parseISO } from "date-fns";
import { useState } from "react";
import { Drawer } from "vaul";
import { plusYears, todayInIndia } from "@/lib/dates";
import { BigButton, SheetHeader } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const select = "h-14 w-full rounded-[14px] bg-white px-3.5 text-xl font-semibold tabular-nums text-label";

/** Pick a travel date with a calendar or with day, month and year dropdowns. */
export function DatePicker({ value, onDone, onClose }: { value: string | null; onDone: (date: string | null) => void; onClose: () => void }) {
  const today = todayInIndia();
  const [date, setDate] = useState(value ?? today);
  const [mode, setMode] = useState<"calendar" | "dropdowns">("calendar");
  const [y, m, d] = date.split("-").map(Number);
  const firstYear = Number(today.slice(0, 4)) - 10;
  const lastYear = Number(plusYears(today, 2).slice(0, 4));
  const set = (year: number, month: number, day: number) => {
    const max = getDaysInMonth(new Date(year, month - 1));
    setDate(`${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, max)).padStart(2, "0")}`);
  };

  return (
    <Drawer.NestedRoot open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-[14px] bg-grouped outline-none">
          <Drawer.Handle className="mt-1.5" />
          <Drawer.Title asChild>
            <div>
              <SheetHeader title="Travel Date" onCancel={onClose} />
            </div>
          </Drawer.Title>
          <div className="flex flex-col gap-5 overflow-y-auto px-5 pt-4 pb-[max(env(safe-area-inset-bottom),24px)]">
            <div role="group" aria-label="Pick date by" className="grid grid-cols-2 gap-0.5 rounded-xl bg-[#e3e3e8] p-[3px]">
              {(["calendar", "dropdowns"] as const).map((option) => (
                <button
                  key={option}
                  onClick={() => setMode(option)}
                  aria-pressed={mode === option}
                  className={`h-10 rounded-[10px] text-[15px] font-semibold capitalize transition-colors ${mode === option ? "bg-white shadow-sm" : ""}`}
                >
                  {option}
                </button>
              ))}
            </div>

            {mode === "calendar" ? (
              <div className="flex justify-center rounded-2xl bg-white p-3 [--rdp-accent-background-color:var(--color-brand-soft)] [--rdp-accent-color:var(--color-brand)] [--rdp-day-height:44px] [--rdp-day-width:44px] [--rdp-today-color:var(--color-today)]">
                <DayPicker
                  mode="single"
                  required
                  selected={parseISO(date)}
                  onSelect={(day) => setDate(format(day, "yyyy-MM-dd"))}
                  defaultMonth={parseISO(date)}
                  captionLayout="dropdown"
                  startMonth={new Date(firstYear, 0)}
                  endMonth={new Date(lastYear, 11)}
                />
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-3">
                <label className="flex flex-col gap-2 text-[15px] text-secondary">
                  Day
                  <select className={select} value={d} onChange={(e) => set(y, m, Number(e.target.value))}>
                    {Array.from({ length: getDaysInMonth(new Date(y, m - 1)) }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {String(i + 1).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-[15px] text-secondary">
                  Month
                  <select className={select} value={m} onChange={(e) => set(y, Number(e.target.value), d)}>
                    {MONTHS.map((name, i) => (
                      <option key={name} value={i + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-[15px] text-secondary">
                  Year
                  <select className={select} value={y} onChange={(e) => set(Number(e.target.value), m, d)}>
                    {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => (
                      <option key={i} value={firstYear + i}>
                        {firstYear + i}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <BigButton onClick={() => onDone(date)}>Use {format(parseISO(date), "EEE, d MMM yyyy")}</BigButton>
            {value && (
              <button onClick={() => onDone(null)} className="h-11 text-[17px] text-link">
                No date yet
              </button>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.NestedRoot>
  );
}
