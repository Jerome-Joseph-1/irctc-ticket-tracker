import { format, parseISO } from "date-fns";
import { todayInIndia } from "@/lib/dates";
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
export const longDayLabel = (date: string) => format(parseISO(date), "EEE, d MMM yyyy");

export type TripStatus = "upcoming" | "past" | "undated";

export function tripStatus(booking: LocalBooking, today = todayInIndia()): TripStatus {
  if (!booking.travelDate) return "undated";
  return booking.travelDate >= today ? "upcoming" : "past";
}

/** Confirmed when every traveller's current status is CNF. Unknown counts as confirmed. */
export const isConfirmed = (booking: LocalBooking) =>
  (booking.travellers ?? []).every((t) => !t.currentStatus?.status || t.currentStatus.status === "CNF");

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
