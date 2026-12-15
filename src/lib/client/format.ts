import { differenceInCalendarDays, differenceInMinutes, format, isToday, parseISO } from "date-fns";
import { instantInIndia, plusDays, todayInIndia } from "@/lib/dates";
import type { LocalBooking } from "./db";

type Place = NonNullable<LocalBooking["origin"]>;
type SeatStatus = NonNullable<NonNullable<LocalBooking["travellers"]>[number]["currentStatus"]>;

/** "SABARMATI BG" → "Sabarmati Bg". Names typed by the user are left as they are. */
const titleCase = (text: string) =>
  text === text.toUpperCase() ? text.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : text;

/** "D M PATEL" → "D M Patel". */
export const personName = (name: string | null | undefined) => (name ? titleCase(name) : "");

export const placeName = (place: Place | null | undefined) => (place?.name ? titleCase(place.name) : place?.code ?? "");

/** "Jaisalmer → Sabarmati Bg", or the train when stations are missing. */
export function routeLabel(booking: LocalBooking) {
  const from = placeName(booking.boardingAt ?? booking.origin);
  const to = placeName(booking.destination);
  if (from && to) return `${from} → ${to}`;
  return from || to || (booking.serviceNumber ? `Train ${booking.serviceNumber}` : "Ticket");
}

export const dayLabel = (date: string) => format(parseISO(date), "EEE d MMM");
/** "Today", "Tomorrow" or "Fri 18 Dec". */
export const dayWord = (date: string, today: string) => (date === today ? "Today" : date === plusDays(today, 1) ? "Tomorrow" : dayLabel(date));

/** "in 3 h 20 min" on the day, "in 3 days" before it, "" once the trip has left or has no date. */
export function leavesIn(booking: LocalBooking, now: number, today: string) {
  const date = booking.travelDate;
  if (!date || date < today) return "";
  if (date > today) {
    const days = differenceInCalendarDays(parseISO(date), parseISO(today));
    return days === 1 ? "" : `in ${days} days`;
  }
  if (!booking.departureTime) return "";
  const left = Math.round((instantInIndia(date, booking.departureTime).getTime() - now) / 60_000);
  if (left <= 0) return "";
  return left < 60 ? `in ${left} min` : `in ${Math.floor(left / 60)} h ${left % 60} min`;
}

export const longDayLabel = (date: string) => format(parseISO(date), "EEE, d MMM yyyy");

export type TripStatus = "upcoming" | "past" | "undated";

export function tripStatus(booking: LocalBooking, today = todayInIndia()): TripStatus {
  if (!booking.travelDate) return "undated";
  return booking.travelDate >= today ? "upcoming" : "past";
}

/** Confirmed when every traveller's current status is CNF. Unknown counts as confirmed. */
export const isConfirmed = (booking: LocalBooking) =>
  (booking.travellers ?? []).every((t) => !t.currentStatus?.status || t.currentStatus.status === "CNF");

/** "CNF", "RAC", "Waitlist": the first status that is not confirmed, else CNF. */
export function statusWord(booking: LocalBooking) {
  const status = (booking.travellers ?? []).find((t) => t.currentStatus?.status && t.currentStatus.status !== "CNF")?.currentStatus?.status ?? "CNF";
  return status === "WL" ? "Waitlist" : status;
}

/** "CNF · B4 23 Lower", "RAC 12", "WL 34" */
export function seatLabel(status: SeatStatus | undefined) {
  if (!status) return "";
  if (!status.status) return status.raw ?? "";
  if (status.waitlistNumber) return `${status.status} ${status.waitlistNumber}`;
  const seat = [status.coach, status.seat, status.seatType && titleCase(status.seatType)].filter(Boolean).join(" ");
  return seat ? `${status.status} · ${seat}` : status.status;
}

/** "4521678903" → "452 167 8903" */
export const pnrLabel = (pnr: string) => (/^\d{10}$/.test(pnr) ? pnr.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3") : pnr);

export function sizeLabel(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** "Just now", "2 min ago", "3 h ago", "10 Dec". */
export function ago(iso: string) {
  const at = parseISO(iso);
  const minutes = differenceInMinutes(new Date(), at);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  return isToday(at) ? `${Math.floor(minutes / 60)} h ago` : format(at, "d MMM");
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** "15h 57m" from departure to arrival, across days. */
export function duration(b: LocalBooking) {
  if (!b.departureTime || !b.arrivalTime) return "";
  const total = (b.arrivalDayOffset ?? 0) * 1440 + minutes(b.arrivalTime) - minutes(b.departureTime);
  if (total <= 0) return "";
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}
