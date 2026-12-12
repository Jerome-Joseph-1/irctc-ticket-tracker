import { TZDate } from "@date-fns/tz";
import { addDays, addYears, format, parseISO } from "date-fns";

const ISO = "yyyy-MM-dd";

/** Calendar date in India, where IRCTC dates live. */
export const todayInIndia = (now = new Date()) => format(new TZDate(now, "Asia/Kolkata"), ISO);

/** A date and `HH:mm` time in India as an instant. India has no daylight saving. */
export const instantInIndia = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

export const plusDays = (date: string, days: number) => format(addDays(parseISO(date), days), ISO);

export const plusYears = (date: string, years: number) => format(addYears(parseISO(date), years), ISO);

/** Device keeps the PDF until travel date + 7. Undated bookings: date added + 120. Server: + 1 year more. */
export function retention(travelDate: string | null | undefined, addedOn: string) {
  const localPurgeOn = travelDate ? plusDays(travelDate, 7) : plusDays(addedOn, 120);
  return { localPurgeOn, serverDeleteOn: plusYears(localPurgeOn, 1) };
}
