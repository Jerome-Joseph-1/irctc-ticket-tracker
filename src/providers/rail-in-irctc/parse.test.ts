import { describe, expect, it } from "vitest";
import { bookingInput } from "@/lib/api/schemas";
import { readTicket } from "@/providers";
import type { TextItem } from "../types";
import emailed from "./fixtures/ers-emailed.json";
import joinedNumbers from "./fixtures/ers-joined-numbers.json";
import printed from "./fixtures/ers-printed.json";
import wrappedClass from "./fixtures/ers-wrapped-class.json";
import { parse, seatStatus } from "./parse";
import { irctc } from ".";

describe("IRCTC ticket reader", () => {
  it("reads the emailed layout (label above value)", () => {
    expect(parse(emailed)).toEqual({
      travelDate: "2030-02-15",
      serviceNumber: "12345",
      serviceName: "SAMPLE EXP",
      reference: "1000000002",
      origin: { name: "ALPHA JN", code: "AAA" },
      boardingAt: { name: "ALPHA JN", code: "AAA" },
      destination: { name: "BRAVO", code: "BBB" },
      departureTime: "15:10",
      arrivalTime: "05:30",
      arrivalDayOffset: 1,
      travelClass: "3A",
      travellers: [
        {
          name: "PASSENGER ONE",
          age: 30,
          gender: "M",
          bookingStatus: { raw: "CNF/B1/10/SIDE LOWER", status: "CNF", coach: "B1", seat: "10", seatType: "SIDE LOWER" },
          currentStatus: { raw: "CNF/B1/10/SIDE LOWER", status: "CNF", coach: "B1", seat: "10", seatType: "SIDE LOWER" },
        },
      ],
      details: { quota: "GN", distanceKm: 500, bookedAt: "2030-01-01T10:00:00+05:30", startDate: "2030-02-15" },
    });
  });

  it("reads the browser printed layout (label: value)", () => {
    const ticket = parse(printed);
    expect(ticket).toMatchObject({
      travelDate: "2030-02-15",
      serviceNumber: "12345",
      serviceName: "SAMPLE EXPRESS",
      reference: "1000000001",
      origin: { name: "ALPHA JN", code: "AAA" },
      boardingAt: { name: "ALPHA JN", code: "AAA" },
      destination: { name: "BRAVO", code: "BBB" },
      travelClass: "SL",
      details: { quota: "GN", distanceKm: 500, bookedAt: "2030-01-01T10:00:00+05:30" },
    });
    expect(ticket?.travellers).toEqual([
      expect.objectContaining({ name: "PASSENGER ONE", age: 30, gender: "M", currentStatus: expect.objectContaining({ coach: "S1", seat: "10", seatType: "SIDE UPPER" }) }),
      expect.objectContaining({ name: "PASSENGER TWO", age: 31, gender: "F", currentStatus: expect.objectContaining({ seat: "11", seatType: "MIDDLE" }) }),
    ]);
    // "N.A." times stay empty for the timetable to fill.
    expect(ticket).not.toHaveProperty("departureTime");
    expect(ticket).not.toHaveProperty("arrivalDayOffset");
  });

  it("reads every passenger when the row number and name share one item", () => {
    // Emailed layout with a two-line "Catering Service Option" column in the header.
    const ticket = parse(joinedNumbers);
    expect(ticket).toMatchObject({ travelDate: "2030-02-15", serviceNumber: "12345", reference: "1000000003", travelClass: "2A", departureTime: "11:20" });
    expect(ticket?.travellers).toEqual([
      expect.objectContaining({ name: "PASSENGER ONE", age: 30, gender: "M", currentStatus: expect.objectContaining({ coach: "A1", seat: "10", seatType: "UPPER" }) }),
      expect.objectContaining({ name: "PASSENGER TWO", age: 40, gender: "M", currentStatus: expect.objectContaining({ status: "RAC", waitlistNumber: 12 }) }),
    ]);
  });

  it("reads a class that wraps onto two lines, and dates the trip by the start date when times are N.A.", () => {
    const ticket = parse(wrappedClass);
    expect(ticket).toMatchObject({ travelDate: "2030-02-16", serviceNumber: "12346", serviceName: "SAMPLE EXP", reference: "1000000004", travelClass: "3E" });
    expect(ticket).not.toHaveProperty("departureTime");
    expect(ticket?.travellers).toEqual([expect.objectContaining({ name: "PASSENGER TWO", age: 40, currentStatus: expect.objectContaining({ status: "WL", waitlistNumber: 7 }) })]);
  });

  it("never reads mobile number, address, fare or transaction id", () => {
    for (const fixture of [emailed, printed]) {
      const text = JSON.stringify(parse(fixture));
      for (const secret of ["9000000000", "Example Road", "1000000000000", "100.0", "1,000"]) expect(text).not.toContain(secret);
    }
  });

  it("gives fields the API accepts, marked as extracted", () => {
    for (const fixture of [emailed, printed, joinedNumbers, wrappedClass]) {
      const input = readTicket(fixture);
      expect(input?.kind).toBe(irctc.kind);
      expect(input?.fieldSources?.reference).toBe("extracted");
      expect(bookingInput.parse(input)).toBeTruthy();
      expect(irctc.details.parse(input?.details)).toBeTruthy();
    }
  });

  it("leaves invalid values empty", () => {
    const broken = emailed.map((item) =>
      item.str === "1000000002"
        ? { ...item, str: "12345" }
        : /^(Departure|Start Date)/.test(item.str)
          ? { ...item, str: item.str.replace(/\d{2}-[A-Za-z]{3}-\d{4}/, "31-Feb-2030") }
          : item,
    );
    const ticket = parse(broken);
    expect(ticket).not.toHaveProperty("reference");
    expect(ticket?.travelDate).toBeUndefined();
  });

  it("ignores PDFs that are not IRCTC tickets", () => {
    const other: TextItem[] = [{ str: "Boarding pass", x: 10, y: 10, w: 50 }];
    expect(parse(other)).toBeNull();
    expect(readTicket(other)).toBeNull();
  });

  it.each([
    ["CNF/B1/10/SIDE LOWER", { status: "CNF", coach: "B1", seat: "10", seatType: "SIDE LOWER" }],
    ["RAC/12", { status: "RAC", waitlistNumber: 12 }],
    ["WL / 34", { raw: "WL/34", status: "WL", waitlistNumber: 34 }],
    ["RLWL/5", { status: "RLWL", waitlistNumber: 5 }],
    ["PQWL/3", { status: "PQWL", waitlistNumber: 3 }],
    ["RAC/S5/12/SIDE LOWER", { status: "RAC", coach: "S5", seat: "12", seatType: "SIDE LOWER" }],
    ["CAN", { status: "CAN", coach: null, seat: null, seatType: null }],
  ])("parses status %s", (text, expected) => {
    expect(seatStatus(text)).toMatchObject(expected);
  });
});
