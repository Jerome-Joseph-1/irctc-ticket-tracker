"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { db } from "@/lib/client/db";
import { dayLabel, duration, isConfirmed, personName, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { useBooking, useDesktop, useHasFile } from "@/lib/client/hooks";
import { openPdf } from "@/lib/client/platform";
import { plusDays, todayInIndia } from "@/lib/dates";
import { Schedule } from "./schedule";
import { BigButton, Card, Icon, paths } from "./ui";

function Field({ label, value, big, sub }: { label: string; value: string; big?: boolean; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[15px] text-secondary">{label}</span>
      <span className={`font-bold tabular-nums ${big ? "text-[34px] leading-tight" : "text-xl"}`}>{value || "—"}</span>
      {sub && <span className="truncate text-[15px] text-secondary">{sub}</span>}
    </div>
  );
}

const fact = "flex min-w-0 flex-col gap-0.5";
const factLabel = "text-xs font-bold tracking-wide text-secondary uppercase";
const panel = "rounded-2xl border border-separator bg-white";

/**
 * `from` names the screen Back returns to: the calendar back button shows the trip's month, like iOS Calendar.
 * On wide screens `pane` drops the Back button, for the ticket beside the Trips list.
 */
export function Ticket({ id, from: tab, pane, onBack, onEdit }: { id: string; from: "calendar" | "trips" | "archive"; pane?: boolean; onBack: () => void; onEdit: () => void }) {
  const booking = useBooking(id);
  const sha = booking?.document?.sha256;
  const onDevice = useHasFile(sha);
  const uploading = useLiveQuery(() => db.outbox.where("bookingId").equals(id).filter((op) => op.type === "upload").count(), [id]);
  const desktop = useDesktop();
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
    const today = todayInIndia();
    const when = booking.travelDate === today ? "Today" : booking.travelDate === plusDays(today, 1) ? "Tomorrow" : null;
    const took = duration(booking);
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex flex-col gap-2 px-7 pt-5 pb-3">
          {!pane && (
            <button onClick={onBack} className="flex w-fit items-center gap-1 text-[15px] font-semibold text-link">
              <Icon d={paths.back} size={16} width={2.6} />
              {backLabel}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              {pane && booking.travelDate && <span className="text-sm text-secondary">{[dayLabel(booking.travelDate), booking.serviceNumber].filter(Boolean).join(" · ")}</span>}
              <h1 className="text-[28px] font-extrabold tracking-tight">{routeLabel(booking)}</h1>
            </div>
            {when && <span className="rounded-[10px] bg-brand-soft px-2.5 py-1 text-[13px] font-bold text-brand-text">{when}</span>}
            <span className="flex-1" />
            <button onClick={onEdit} className="h-10 rounded-xl border border-separator bg-white px-4 text-[15px] font-semibold">
              Edit
            </button>
            {sha && (
              <button
                onClick={open}
                className="flex h-10 items-center gap-2 rounded-xl bg-link px-[18px] text-[15px] font-bold text-white shadow-[0_4px_0_var(--color-link-edge)] transition-[translate,box-shadow] duration-75 active:translate-y-1 active:shadow-none"
              >
                <Icon d={paths.pdf} size={18} />
                Open Ticket
              </button>
            )}
          </div>
        </header>
        <div className="@container min-h-0 flex-1 overflow-y-auto px-7 pt-2 pb-7">
          <div className="grid max-w-[1120px] items-start gap-5 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
            <div className="flex flex-col gap-5">
              <section className={`${panel} flex flex-col gap-5 px-6 py-[22px]`}>
                <div className="grid grid-cols-[auto_1fr_auto] items-center gap-5">
                  <div className={fact}>
                    <span className="text-[13px] text-secondary">Departs</span>
                    <span className="text-[40px] leading-tight font-extrabold tracking-tight tabular-nums">{booking.departureTime ?? "—"}</span>
                    <span className="text-[15px] font-semibold">{placeName(from)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full bg-brand" />
                    <span className="h-0.5 flex-1 bg-[#bfe6cc]" />
                    {took && <span className="rounded-xl bg-grouped px-2.5 py-1 text-[13px] whitespace-nowrap text-secondary">{took}</span>}
                    <span className="h-0.5 flex-1 bg-[#bfe6cc]" />
                    <span className="size-2.5 rounded-full bg-brand" />
                  </div>
                  <div className={`${fact} text-right`}>
                    <span className="text-[13px] text-secondary">{arrivalDay ? `Arrives ${arrivalDay}` : "Arrives"}</span>
                    <span className="text-[40px] leading-tight font-extrabold tracking-tight tabular-nums">{booking.arrivalTime ?? "—"}</span>
                    <span className="text-[15px] font-semibold">{placeName(booking.destination)}</span>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-4 border-t border-separator pt-[18px]">
                  {[
                    ["Date", booking.travelDate ? dayLabel(booking.travelDate) : "Needs a date"],
                    ["Train", booking.serviceNumber],
                    ["Class", booking.travelClass],
                    ["PNR", booking.reference && pnrLabel(booking.reference)],
                  ].map(([label, value]) => (
                    <div key={label} className={fact}>
                      <span className={factLabel}>{label}</span>
                      <span className="truncate text-[17px] font-semibold tabular-nums">{value || "—"}</span>
                    </div>
                  ))}
                </div>
              </section>
              {!!booking.travellers?.length && (
                <section className={`${panel} flex flex-col px-5 py-[18px]`}>
                  <h2 className="mb-2 text-lg font-bold">Passengers</h2>
                  <div className={`grid grid-cols-[1.4fr_0.8fr_0.8fr_1fr] border-b border-separator pb-1.5 ${factLabel}`}>
                    <span>Name</span>
                    <span>Age</span>
                    <span>Status</span>
                    <span>Seat</span>
                  </div>
                  {booking.travellers.map((t, i) => {
                    const status = t.currentStatus ?? t.bookingStatus;
                    const waiting = status?.status && status.status !== "CNF";
                    return (
                      <div key={i} className="grid min-h-12 grid-cols-[1.4fr_0.8fr_0.8fr_1fr] items-center border-b border-separator text-[15px] last:border-b-0">
                        <span className="truncate font-semibold">{personName(t.name) || `Passenger ${i + 1}`}</span>
                        <span className="text-secondary">{[t.age, t.gender].filter((v) => v !== null && v !== undefined).join(" · ")}</span>
                        <span>
                          {status?.status && (
                            <span className={`rounded-lg px-2 py-0.5 text-[13px] font-bold ${waiting ? "bg-attention-soft text-attention-text" : "bg-brand-soft text-brand-text"}`}>{status.status}</span>
                          )}
                        </span>
                        <span>{seatLabel(status).split(" · ")[1] ?? seatLabel(status)}</span>
                      </div>
                    );
                  })}
                  {!isConfirmed(booking) && <span className="pt-2 text-[13px] text-secondary">Status as printed on the ticket. Check IRCTC for the latest.</span>}
                </section>
              )}
            </div>
            <div className="flex flex-col gap-5">
              <Schedule booking={booking} />
              {sha ? (
                <section className={`${panel} flex items-center gap-3.5 px-5 py-[18px]`}>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#e6f0fc] text-link">
                    <Icon d={paths.pdf} size={24} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-base font-bold">Ticket PDF</span>
                    <span className="text-sm text-secondary">{pdfNote}</span>
                  </span>
                  {onDevice && !uploading && <Icon d={paths.check} size={18} stroke="var(--color-brand)" width={3} />}
                </section>
              ) : (
                <button onClick={onEdit} className={`${panel} h-[52px] text-[17px] text-link`}>
                  Add the PDF
                </button>
              )}
            </div>
          </div>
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

        <Schedule booking={booking} />
      </div>
    </div>
  );
}
