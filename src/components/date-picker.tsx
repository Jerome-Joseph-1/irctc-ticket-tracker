"use client";

import { DayPicker } from "@daypicker/react";
import { addMonths, addYears, format, getDaysInMonth, parseISO, setMonth, startOfMonth } from "date-fns";
import * as Popover from "@radix-ui/react-popover";
import { motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Drawer } from "vaul";
import { plusYears, todayInIndia } from "@/lib/dates";
import { BigButton, Icon, SheetHeader, paths } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const chevron = "M9 5l7 7-7 7";
const select =
  "h-14 w-full appearance-none rounded-[14px] bg-white bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%236E6E73' stroke-width='2'/%3E%3C/svg%3E\")] bg-[position:right_14px_center] bg-no-repeat px-3.5 text-xl font-semibold tabular-nums text-label";
const segment = (on: boolean) => `h-10 rounded-[10px] text-[15px] font-semibold transition-colors ${on ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : ""}`;

/** Pick a travel date with a calendar or with day, month and year dropdowns. */
export function DatePicker({ value, onDone, onClose }: { value: string | null; onDone: (date: string | null) => void; onClose: () => void }) {
  const today = todayInIndia();
  const [date, setDate] = useState(value ?? today);
  const [mode, setMode] = useState<"calendar" | "dropdowns">("calendar");
  const [shown, setShown] = useState(() => startOfMonth(parseISO(date)));
  const [months, setMonths] = useState(false);
  const [y, m, d] = date.split("-").map(Number);
  const firstYear = Number(today.slice(0, 4)) - 10;
  const lastYear = Number(plusYears(today, 2).slice(0, 4));
  const set = (year: number, month: number, day: number) => setDate(`${year}-${pad(month)}-${pad(Math.min(day, getDaysInMonth(new Date(year, month - 1))))}`);
  const move = (step: number) => setShown(months ? addYears(shown, step) : addMonths(shown, step));
  const picked = parseISO(date);

  return (
    <Drawer.NestedRoot open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/20" />
        <Drawer.Content className="app-column fixed inset-x-0 top-[max(env(safe-area-inset-top),14px)] bottom-0 z-50 flex flex-col rounded-t-[14px] bg-grouped outline-none">
          <Drawer.Handle className="mt-1.5" />
          <Drawer.Title asChild>
            <div>
              <SheetHeader title="Travel Date" onCancel={onClose} />
            </div>
          </Drawer.Title>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(env(safe-area-inset-bottom),34px)]">
            <div role="group" aria-label="Pick date by" className="grid grid-cols-2 gap-0.5 rounded-xl bg-[#e3e3e8] p-[3px]">
              <button onClick={() => { setMode("calendar"); setShown(startOfMonth(picked)); setMonths(false); }} aria-pressed={mode === "calendar"} className={segment(mode === "calendar")}>
                Calendar
              </button>
              <button onClick={() => setMode("dropdowns")} aria-pressed={mode === "dropdowns"} className={segment(mode === "dropdowns")}>
                Dropdowns
              </button>
            </div>

            {mode === "calendar" ? (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-2 rounded-2xl bg-white px-3 pt-4 pb-3">
                <div className="flex items-center pr-1 pl-2">
                  <span className="flex min-w-0 flex-1">
                    <button onClick={() => setMonths(!months)} aria-expanded={months} className="flex h-11 items-center gap-1.5 text-[17px] font-bold">
                      {format(shown, months ? "yyyy" : "MMMM yyyy")}
                      <span className={`transition-transform duration-200 ${months ? "rotate-90" : ""}`}>
                        <Icon d={chevron} size={16} stroke="var(--color-link)" width={3} />
                      </span>
                    </button>
                  </span>
                  <button onClick={() => move(-1)} aria-label={months ? "Previous year" : "Previous month"} className="flex size-11 items-center justify-center">
                    <Icon d="M15 5l-7 7 7 7" size={22} stroke="var(--color-link)" width={2.6} />
                  </button>
                  <button onClick={() => move(1)} aria-label={months ? "Next year" : "Next month"} className="flex size-11 items-center justify-center">
                    <Icon d={chevron} size={22} stroke="var(--color-link)" width={2.6} />
                  </button>
                </div>
                {months ? (
                  <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-3 gap-2 px-1 pt-1 pb-2">
                    {MONTHS.map((name, i) => (
                      <button
                        key={name}
                        onClick={() => { setShown(setMonth(shown, i)); setMonths(false); }}
                        aria-pressed={i === shown.getMonth()}
                        className={`h-[52px] rounded-[14px] text-[17px] transition-colors ${i === shown.getMonth() ? "bg-brand font-bold text-white" : "bg-grouped font-medium"}`}
                      >
                        {name}
                      </button>
                    ))}
                  </motion.div>
                ) : (
                  <DayPicker
                    mode="single"
                    required
                    selected={picked}
                    onSelect={(day) => setDate(format(day, "yyyy-MM-dd"))}
                    month={shown}
                    onMonthChange={setShown}
                    hideNavigation
                    formatters={{ formatWeekdayName: (day) => format(day, "EEEEE") }}
                    classNames={{
                      month_caption: "hidden",
                      month_grid: "w-full",
                      weekday: "pb-1 text-[13px] font-normal text-secondary",
                      day: "h-12 p-0 text-center",
                      day_button: "mx-auto flex size-10 items-center justify-center rounded-full text-xl transition-colors",
                      selected: "font-bold [&>button]:bg-brand [&>button]:text-white",
                      today: "font-bold text-today",
                      outside: "invisible",
                    }}
                  />
                )}
              </motion.div>
            ) : (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5">
                <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-3">
                  <label className="flex flex-col gap-2 text-[15px] text-secondary">
                    Day
                    <select className={select} value={d} onChange={(e) => set(y, m, Number(e.target.value))}>
                      {Array.from({ length: getDaysInMonth(new Date(y, m - 1)) }, (_, i) => (
                        <option key={i} value={i + 1}>{pad(i + 1)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-2 text-[15px] text-secondary">
                    Month
                    <select className={select} value={m} onChange={(e) => set(y, Number(e.target.value), d)}>
                      {MONTHS.map((name, i) => (
                        <option key={name} value={i + 1}>{pad(i + 1)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-2 text-[15px] text-secondary">
                    Year
                    <select className={select} value={y} onChange={(e) => set(Number(e.target.value), m, d)}>
                      {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => (
                        <option key={i} value={firstYear + i}>{firstYear + i}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <span className="text-center text-[17px]">{format(picked, "EEEE, d MMMM yyyy")}</span>
              </motion.div>
            )}

            <span className="flex-1" />
            <BigButton onClick={() => onDone(date)}>Use {format(picked, y === Number(today.slice(0, 4)) ? "d MMM" : "d MMM yyyy")}</BigButton>
            {value && (
              <button onClick={() => onDone(null)} className="-mt-2 h-11 text-[17px] text-link">
                No date yet
              </button>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.NestedRoot>
  );
}

/** Desktop: a calendar under the travel date field. `pdfDate` is the date the PDF gave, if any. */
export function DatePopover({ value, pdfDate, onDone, children }: { value: string | null; pdfDate?: string | null; onDone: (date: string | null) => void; children: ReactNode }) {
  const today = todayInIndia();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(value ?? today);
  const [shown, setShown] = useState(() => startOfMonth(parseISO(date)));
  const done = (next: string | null) => {
    onDone(next);
    setOpen(false);
  };
  const toggle = (next: boolean) => {
    if (next) {
      setDate(value ?? today);
      setShown(startOfMonth(parseISO(value ?? today)));
    }
    setOpen(next);
  };
  const step = "flex size-8 items-center justify-center rounded-full bg-grouped text-link";

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          aria-label="Travel date"
          className="z-50 flex animate-pop [zoom:var(--zoom)] w-[354px] flex-col gap-2.5 rounded-2xl border border-separator bg-white p-4 shadow-[0_16px_40px_rgba(0,0,0,0.18)] outline-none"
        >
          <div className="flex items-center gap-1">
            <span className="flex-1 text-[17px] font-bold">{format(shown, "MMMM yyyy")}</span>
            <button onClick={() => setShown(addMonths(shown, -1))} aria-label="Previous month" className={step}>
              <Icon d={paths.back} size={16} width={2.6} />
            </button>
            <button onClick={() => setShown(addMonths(shown, 1))} aria-label="Next month" className={step}>
              <Icon d={paths.chevron} size={16} width={2.6} />
            </button>
          </div>
          <DayPicker
            mode="single"
            required
            selected={parseISO(date)}
            onSelect={(day) => setDate(format(day, "yyyy-MM-dd"))}
            month={shown}
            onMonthChange={setShown}
            hideNavigation
            formatters={{ formatWeekdayName: (day) => format(day, "EEEEE") }}
            classNames={{
              month_caption: "hidden",
              month_grid: "w-full",
              weekday: "pb-1 text-xs font-bold text-secondary",
              day: "h-[38px] p-0 text-center text-sm font-medium",
              day_button: "mx-auto flex size-9 items-center justify-center rounded-full transition-colors hover:bg-grouped",
              selected: "font-extrabold [&>button]:bg-link! [&>button]:text-white",
              today: "font-extrabold text-today",
              outside: "text-[#aeaeb2]",
            }}
          />
          {pdfDate && (
            <span className="rounded-[10px] bg-attention-soft px-2.5 py-2 text-[13px] text-attention-text">
              The PDF says {format(parseISO(pdfDate), "d MMM")}. Change it only if the PDF is wrong.
            </span>
          )}
          <button onClick={() => done(date)} className="h-[38px] rounded-[10px] bg-link text-[15px] font-bold text-white">
            Done
          </button>
          {value && (
            <button onClick={() => done(null)} className="h-8 text-sm text-link">
              No date yet
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
