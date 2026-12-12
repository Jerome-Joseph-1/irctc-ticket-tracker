import { differenceInCalendarDays, format, isValid, parse as parseDate } from "date-fns";
import type { ParsedTicket, TextItem } from "../types";

type Line = TextItem[];
type Traveller = NonNullable<ParsedTicket["travellers"]>[number];
type SeatStatus = NonNullable<Traveller["bookingStatus"]>;

const center = (item: TextItem) => item.x + item.w / 2;

/**
 * Items within 8 points of the previous item vertically form one line, read left to right, so a
 * table cell that wraps ("THIRD AC ECONOMY" over "(3E)") stays on its row.
 */
function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && item.y - line.at(-1)!.y <= 8) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

const nearest = (items: TextItem[], to: TextItem) =>
  items.reduce((a, b) => (Math.abs(center(a) - center(to)) <= Math.abs(center(b) - center(to)) ? a : b));

/**
 * A label's value is the text after it in the same item ("PNR No: 6549516348"), else the items on
 * the next line that sit under it rather than under another label (label above value).
 */
function field(lines: Line[], label: RegExp): string | undefined {
  const pattern = new RegExp(`^(?:${label.source})(?![A-Za-z])\\s*[:*]?\\s*(.*)$`, "i");
  for (const [i, line] of lines.entries()) {
    for (const item of line) {
      const match = pattern.exec(item.str);
      if (!match) continue;
      if (match[1]) return match[1].trim();
      const below = lines[i + 1];
      if (!below || below[0].y - item.y > 30) return undefined;
      const cell = below
        .filter((value) => nearest(line, value) === item && Math.abs(center(value) - center(item)) < 60)
        .sort((a, b) => a.y - b.y);
      return cell.length ? cell.map((value) => value.str).join(" ") : undefined;
    }
  }
  return undefined;
}

const STATION = /^(.+?)\s*\(([A-Z0-9]{1,8})\)$/;

function station(text: string | undefined) {
  const match = text && STATION.exec(text);
  return match ? { name: match[1].trim().slice(0, 80), code: match[2] } : undefined;
}

/** "SLEEPER CLASS (SL)" → "SL" */
const code = (text: string | undefined) => text && /\(([A-Z0-9]{1,8})\)\s*$/.exec(text)?.[1];

function date(text: string | undefined) {
  const match = text && /\b(\d{2}-[A-Za-z]{3}-\d{4})\b/.exec(text);
  if (!match) return undefined;
  const parsed = parseDate(match[1], "dd-MMM-yyyy", new Date(2000, 0, 1));
  return isValid(parsed) ? format(parsed, "yyyy-MM-dd") : undefined;
}

const time = (text: string | undefined) => (text && /\b([01]\d|2[0-3]):[0-5]\d\b/.exec(text)?.[0]) || undefined;

/** "CNF/B5/55/SIDE LOWER", "RAC/12", "WL/34", "CAN" */
export function seatStatus(text: string): SeatStatus {
  const raw = text.replace(/\s*\/\s*/g, "/").trim().slice(0, 40);
  const [status, ...rest] = raw.split("/");
  if (rest.length === 1 && /^\d+$/.test(rest[0])) return { raw, status, waitlistNumber: Number(rest[0]) };
  return {
    raw,
    status: status.slice(0, 12),
    coach: rest[0]?.slice(0, 8) || null,
    seat: rest[1]?.slice(0, 8) || null,
    seatType: rest.slice(2).join(" ").slice(0, 16) || null,
  };
}

const GENDER: Record<string, Traveller["gender"]> = { M: "M", MALE: "M", F: "F", FEMALE: "F", T: "T", TRANSGENDER: "T" };

/**
 * Rows of the passenger table, split by the header's column centres. A row starts with its number,
 * alone ("1.") or joined to the name ("1. A PASSENGER").
 */
function travellers(lines: Line[]): Traveller[] {
  const start = lines.findIndex((line) => line.some((i) => i.str === "Name") && line.some((i) => i.str === "Age"));
  if (start < 0) return [];
  const columns = lines[start].map((item) => ({ name: item.str.toLowerCase(), at: center(item) }));
  const result: Traveller[] = [];
  for (const line of lines.slice(start + 1)) {
    const number = /^\d{1,2}\.?(?:\s+(.*))?$/.exec(line[0].str);
    if (!number) break;
    const cells: Record<string, string> = number[1] ? { name: number[1] } : {};
    for (const item of line.slice(1)) {
      const column = columns.reduce((a, b) => (Math.abs(a.at - center(item)) <= Math.abs(b.at - center(item)) ? a : b));
      cells[column.name] = cells[column.name] ? `${cells[column.name]} ${item.str}` : item.str;
    }
    const age = Number(cells.age);
    const gender = cells.gender ?? cells.sex;
    result.push({
      ...(cells.name && { name: cells.name.slice(0, 80) }),
      age: Number.isInteger(age) && age >= 0 && age <= 125 && cells.age ? age : null,
      gender: (gender && GENDER[gender.toUpperCase()]) || null,
      ...(cells["booking status"] && { bookingStatus: seatStatus(cells["booking status"]) }),
      ...(cells["current status"] && { currentStatus: seatStatus(cells["current status"]) }),
    });
  }
  return result.slice(0, 9);
}

/**
 * Reads an IRCTC Electronic Reservation Slip. Two layouts are known: browser printed (2021,
 * "Label: value") and emailed (2023, label above value). Mobile number, address, fare,
 * transaction id and GST details are never read.
 */
export function parse(items: TextItem[]): ParsedTicket | null {
  if (!items.some((item) => item.str.includes("Electronic Reservation Slip"))) return null;
  const lines = toLines(items);
  const get = (label: RegExp) => field(lines, label);

  // Emailed layout: one row with the booked from, boarding and destination stations.
  const header = lines.findIndex((line) => line.some((item) => /^Booked from$/i.test(item.str)));
  const row = header >= 0 ? lines[header + 1]?.map((item) => station(item.str)).filter((s) => s !== undefined) : [];
  const [origin, boardingAt, destination] =
    row?.length === 3 ? row : [station(get(/From/)), station(get(/Boarding At/)), station(get(/To/))];

  const departure = get(/(?:Scheduled\s+)?Departure/);
  const arrival = get(/(?:Scheduled\s+)?Arrival/);
  const departureDate = date(departure);
  const arrivalDate = date(arrival);
  const startDate = date(get(/Start Date/));
  // "Departure* N.A." on some tickets: the train's start date is the best date left.
  const travelDate = departureDate ?? date(get(/Date Of Boarding/)) ?? date(get(/Date Of Journey/)) ?? startDate;
  const offset = departureDate && arrivalDate ? differenceInCalendarDays(arrivalDate, departureDate) : undefined;

  const train = /^(\d{5})\s*\/\s*(.+)$/.exec(get(/Train No\.?\s*(?:&|\/)\s*Name/) ?? "");
  const pnr = get(/PNR(?:\s*No\.?)?/);
  const distance = /^(\d{1,5})\s*KM$/i.exec(get(/Distance/) ?? "");
  const booked = /^(\d{2}-[A-Za-z]{3}-\d{4})\s+(\d{2}:\d{2}:\d{2})/.exec(get(/(?:Date & Time Of Booking|Booking Date)/) ?? "");
  const bookedOn = booked && date(booked[1]);
  const passengers = travellers(lines);

  const details = {
    ...(code(get(/Quota/)) && { quota: code(get(/Quota/)) }),
    ...(distance && { distanceKm: Number(distance[1]) }),
    ...(bookedOn && { bookedAt: `${bookedOn}T${booked[2]}+05:30` }),
    ...(startDate && { startDate }),
  };
  const fields: ParsedTicket = {
    travelDate,
    serviceNumber: train?.[1],
    serviceName: train?.[2].trim().slice(0, 80),
    reference: pnr && /^\d{10}$/.test(pnr) ? pnr : undefined,
    origin,
    boardingAt,
    destination,
    departureTime: time(departure),
    arrivalTime: time(arrival),
    arrivalDayOffset: offset !== undefined && offset >= 0 && offset <= 5 ? offset : undefined,
    travelClass: code(get(/Class/)),
    travellers: passengers.length ? passengers : undefined,
    details: Object.keys(details).length ? details : undefined,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as ParsedTicket;
}
