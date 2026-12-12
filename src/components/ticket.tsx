"use client";

import { format, parseISO } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { db } from "@/lib/client/db";
import { dayLabel, isConfirmed, personName, placeName, pnrLabel, routeLabel, seatLabel } from "@/lib/client/format";
import { useBooking, useHasFile } from "@/lib/client/hooks";
import { openPdf } from "@/lib/client/platform";
import { plusDays } from "@/lib/dates";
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

/** `from` names the screen Back returns to: the calendar back button shows the trip's month, like iOS Calendar. */
export function Ticket({ id, from: tab, onBack, onEdit }: { id: string; from: "calendar" | "trips" | "archive"; onBack: () => void; onEdit: () => void }) {
  const booking = useBooking(id);
  const sha = booking?.document?.sha256;
  const onDevice = useHasFile(sha);
  const uploading = useLiveQuery(() => db.outbox.where("bookingId").equals(id).filter((op) => op.type === "upload").count(), [id]);
  if (!booking) return null;

  const from = booking.boardingAt ?? booking.origin;
  const arrivalDay = booking.travelDate && booking.arrivalDayOffset ? format(parseISO(plusDays(booking.travelDate, booking.arrivalDayOffset)), "EEE") : "";
  const open = async () => {
    if (sha && !(await openPdf(id, sha))) toast("The PDF is not on this phone. Connect to the internet to open it.");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-grouped">
      <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),8px)]">
        <button onClick={onBack} className="-ml-1.5 flex h-11 items-center gap-0.5 text-[17px] text-link">
          <Icon d={paths.back} width={2.6} />
          {tab === "trips" ? "Trips" : tab === "archive" ? "Archive" : booking.travelDate ? format(parseISO(booking.travelDate), "MMMM") : "Calendar"}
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
              {uploading ? "Saved on this phone. Uploads when online" : onDevice ? `Works offline until ${booking.localPurgeOn ? format(parseISO(booking.localPurgeOn), "d MMM") : "your trip"}` : "Opens when online"}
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
