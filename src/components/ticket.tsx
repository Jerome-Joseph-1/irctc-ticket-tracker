"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { db } from "@/lib/client/db";
import { dayLabel, dayWord, duration, isConfirmed, leavesIn, personName, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { useBooking, useDesktop, useHasFile, useNow } from "@/lib/client/hooks";
import { openPdf } from "@/lib/client/platform";
import { plusDays, todayInIndia } from "@/lib/dates";
import { Coaches, coachesOf, Schedule, ScheduleCard, useStops } from "./schedule";
import { BigButton, Card, Icon, paths } from "./ui";

function Field({ label, value, big, sub }: { label: string; value: string; big?: boolean; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[15px] text-secondary">{label}</span>
      <span className={`font-bold tabular-nums ${big ? "text-[34px] leading-tight max-[320px]:text-[26px]" : "text-xl"}`}>{value || "—"}</span>
      {sub && <span className="truncate text-[15px] text-secondary">{sub}</span>}
    </div>
  );
}

const fact = "flex min-w-0 flex-col gap-0.5";
const factLabel = "text-[13px] text-secondary";

/**
 * `from` names the screen Back returns to: the calendar back button shows the trip's month, like iOS Calendar.
 * On wide screens the ticket fills the side panel, and Back closes it.
 */
export function Ticket({ id, from: tab, onBack, onEdit }: { id: string; from: "calendar" | "trips" | "archive"; onBack: () => void; onEdit: () => void }) {
  const booking = useBooking(id);
  const sha = booking?.document?.sha256;
  const onDevice = useHasFile(sha);
  const uploading = useLiveQuery(() => db.outbox.where("bookingId").equals(id).filter((op) => op.type === "upload").count(), [id]);
  const desktop = useDesktop();
  const stops = useStops(booking);
  const now = useNow();
  if (!booking) return null;

  const from = booking.boardingAt ?? booking.origin;
  const arrivalDay = booking.travelDate && booking.arrivalDayOffset ? format(parseISO(plusDays(booking.travelDate, booking.arrivalDayOffset)), "EEE") : "";
  const open = async () => {
    if (sha && !(await openPdf(id, sha))) toast("The PDF is not on this phone. Connect to the internet to open it.");
  };
  const pdfNote = uploading
    ? `Saved on this ${desktop ? "device" : "phone"}. Uploads when online`
    : onDevice
      ? `Works offline until ${booking.localPurgeOn ? format(parseISO(booking.localPurgeOn), "d MMM") : "your trip"}`
      : "Opens when online";
  const backLabel = tab === "trips" ? "Trips" : tab === "archive" ? "Archive" : booking.travelDate ? format(parseISO(booking.travelDate), "MMMM") : "Calendar";

  if (desktop) {
    const people = booking.travellers ?? [];
    const today = todayInIndia();
    const soon = booking.travelDate === today || booking.travelDate === plusDays(today, 1);
    const when = booking.travelDate ? [dayWord(booking.travelDate, today), leavesIn(booking, now, today)].filter(Boolean).join(" · ") : "Needs a date";
    const copyPnr = async () => {
      await navigator.clipboard.writeText(booking.reference!);
      toast("PNR copied");
    };
    const soft = "flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 text-[15px] font-semibold shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_1px_2px_rgb(0_0_0/0.06)]";
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="relative z-10 flex flex-col gap-3.5 border-b border-black/6 bg-white px-6 pt-[18px] pb-3.5 shadow-[0_6px_14px_-8px_rgb(0_0_0/0.18)]">
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className={`text-[13px] font-semibold ${soon ? "text-brand-text" : "text-secondary"}`}>{when}</span>
              <h2 className="text-[22px] font-bold tracking-tight">{routeLabel(booking)}</h2>
              {(booking.serviceNumber || booking.serviceName) && <span className="text-sm text-secondary">{[booking.serviceNumber, booking.serviceName].filter(Boolean).join(" ")}</span>}
            </div>
            <button onClick={onBack} aria-label="Close" className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-grouped">
              <Icon d={paths.close} size={16} width={2.4} />
            </button>
          </div>
          <div className="flex gap-2">
            {sha ? (
              <button
                onClick={open}
                className="flex h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-link text-[15px] font-semibold text-white shadow-press-blue transition-[translate,box-shadow] duration-75 active:translate-y-[3px] active:shadow-none"
              >
                <Icon d={paths.pdf} size={17} />
                Open ticket PDF
              </button>
            ) : (
              <button onClick={onEdit} className={`${soft} flex-1 justify-center text-link`}>
                Add the PDF
              </button>
            )}
            <button onClick={onEdit} className={soft}>
              Edit
            </button>
            {booking.reference && (
              <button onClick={copyPnr} aria-label="Copy PNR" className={soft}>
                <Icon d="M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" size={16} />
                PNR
              </button>
            )}
          </div>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-[18px] pb-6">
          <section className="card flex flex-col gap-4 px-5 py-[18px]">
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3.5">
              <div className={fact}>
                <span className="text-[32px] font-bold tracking-tight tabular-nums">{booking.departureTime ?? "—"}</span>
                <span className="text-sm font-semibold">{from?.code ?? placeName(from)}</span>
                {from?.code && <span className="truncate text-[13px] text-secondary">{placeName(from)}</span>}
              </div>
              <div className="flex flex-col items-center gap-1.5 text-xs text-secondary">
                <span className="font-semibold">{duration(booking)}</span>
                <span className="h-0.5 w-full bg-[#bfe6cc]" />
                <span>{stops?.mine ? `${stops.leave - stops.board - 1} stops` : ""}</span>
              </div>
              <div className={`${fact} text-right`}>
                <span className="text-[32px] font-bold tracking-tight tabular-nums">{booking.arrivalTime ?? "—"}</span>
                <span className="text-sm font-semibold">{[booking.destination?.code ?? placeName(booking.destination), arrivalDay].filter(Boolean).join(" · ")}</span>
                {booking.destination?.code && <span className="truncate text-[13px] text-secondary">{placeName(booking.destination)}</span>}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 border-t border-separator pt-3.5">
              <div className={fact}>
                <span className={factLabel}>{booking.travelDate ? "Date" : "Class"}</span>
                <span className="text-[15px] font-semibold">{booking.travelDate ? format(parseISO(booking.travelDate), "EEE d MMM") : (booking.travelClass ?? "—")}</span>
              </div>
              <div className={fact}>
                <span className={factLabel}>{booking.travelDate ? "Class" : "PNR"}</span>
                <span className="text-[15px] font-semibold tabular-nums">{booking.travelDate ? (booking.travelClass ?? "—") : booking.reference ? pnrLabel(booking.reference) : "—"}</span>
              </div>
              <div className={fact}>
                <span className={factLabel}>{booking.travelDate ? "PNR" : "Ticket"}</span>
                <span className="text-[15px] font-semibold tabular-nums">{booking.travelDate ? (booking.reference ? pnrLabel(booking.reference) : "—") : sha ? "PDF saved" : "No PDF"}</span>
              </div>
            </div>
            {sha && (
              <span className="flex items-center gap-1.5 text-[13px] text-secondary">
                {onDevice && !uploading && <Icon d={paths.check} size={14} stroke="var(--color-brand)" width={3} />}
                {pdfNote}
              </span>
            )}
          </section>
          {!!people.length && (
            <section className="card px-5 pt-1.5 pb-1">
              <h3 className="pt-3 pb-1.5 text-[13px] font-semibold text-secondary">Passengers</h3>
              {people.map((t, i) => {
                const status = t.currentStatus ?? t.bookingStatus;
                const waiting = status?.status && status.status !== "CNF";
                const seat = seatLabel(status);
                return (
                  <div key={i} className="flex min-h-[52px] items-center gap-3 border-t border-[#f0f0f3]">
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="truncate text-[15px] font-semibold">{personName(t.name) || `Passenger ${i + 1}`}</span>
                      <span className="text-[13px] text-secondary">{[t.age, t.gender].filter((v) => v !== null && v !== undefined).join(" · ")}</span>
                    </span>
                    {seat && (
                      <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap ${waiting ? "bg-attention-soft text-attention-text" : "bg-brand-soft text-brand-text"}`}>{seat}</span>
                    )}
                  </div>
                );
              })}
              {!isConfirmed(booking) && <p className="border-t border-[#f0f0f3] py-2.5 text-[13px] text-secondary">Status as printed on the ticket. Check IRCTC for the latest.</p>}
            </section>
          )}
          {!!stops?.coaches.length && (
            <section className="card flex flex-col gap-3 px-5 py-[18px]">
              <h2 className="text-lg font-bold">Coach position</h2>
              <Coaches coaches={stops.coaches} yours={coachesOf(booking)} />
            </section>
          )}
          <ScheduleCard booking={booking} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-grouped">
      <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),8px)]">
        <button onClick={onBack} className="-ml-1.5 flex h-11 items-center gap-0.5 text-[17px] text-link">
          <Icon d={paths.back} width={2.6} />
          {backLabel}
        </button>
        <button onClick={onEdit} className="h-11 text-[17px] text-link">
          Edit
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-2 pb-8">
        <h1 className="text-[30px] leading-tight font-bold tracking-tight">{routeLabel(booking)}</h1>

        <Card className="grid grid-cols-2 gap-x-4 gap-y-5 p-5">
          <Field label="Date" value={booking.travelDate ? dayLabel(booking.travelDate) : "Needs a date"} />
          <Field label="Train" value={booking.serviceNumber ?? ""} />
          <Field label="Departs" value={booking.departureTime ?? ""} big sub={placeName(from)} />
          <Field label={arrivalDay ? `Arrives ${arrivalDay}` : "Arrives"} value={booking.arrivalTime ?? ""} big sub={placeName(booking.destination)} />
          <Field label="Class" value={booking.travelClass ?? ""} />
          <Field label="PNR" value={booking.reference ? pnrLabel(booking.reference) : ""} />
        </Card>

        {sha ? (
          <div className="flex flex-col gap-3">
            <BigButton tone="blue" onClick={open}>
              <Icon d={paths.pdf} size={22} width={2.2} />
              Open Ticket
            </BigButton>
            <span className="flex items-center justify-center gap-1.5 text-[15px] text-secondary">
              {onDevice && <Icon d={paths.check} size={16} stroke="var(--color-brand)" width={3} />}
              {pdfNote}
            </span>
          </div>
        ) : (
          <button onClick={onEdit} className="h-[52px] rounded-[14px] bg-white text-[17px] text-link">
            Add the PDF
          </button>
        )}

        {!!booking.travellers?.length && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[22px] font-bold">Passengers</h2>
            <Card className="px-4">
              {booking.travellers.map((t, i) => {
                const seat = seatLabel(t.currentStatus ?? t.bookingStatus);
                const waiting = t.currentStatus?.status && t.currentStatus.status !== "CNF";
                return (
                  <div key={i} className="flex min-h-[60px] items-center gap-3 border-b-[0.5px] border-separator last:border-b-0">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[17px]">{personName(t.name) || `Passenger ${i + 1}`}</span>
                      <span className="text-[13px] text-secondary">{[t.age, t.gender].filter((v) => v !== null && v !== undefined).join(" · ")}</span>
                    </span>
                    {seat && (
                      <span className={`rounded-[10px] px-2.5 py-1.5 text-[15px] font-semibold whitespace-nowrap ${waiting ? "bg-attention-soft text-attention-text" : "bg-brand-soft text-brand-text"}`}>
                        {seat}
                      </span>
                    )}
                  </div>
                );
              })}
            </Card>
            {!isConfirmed(booking) && <span className="px-1 text-[13px] text-secondary">Status as printed on the ticket. Check IRCTC for the latest.</span>}
          </div>
        )}

        {!!stops?.coaches.length && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[22px] font-bold">Coach position</h2>
            <Card className="p-4">
              <Coaches coaches={stops.coaches} yours={coachesOf(booking)} />
            </Card>
          </div>
        )}

        <Schedule booking={booking} />
      </div>
    </div>
  );
}
