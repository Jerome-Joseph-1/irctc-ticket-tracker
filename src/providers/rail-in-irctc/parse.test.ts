import { describe, expect, it } from "vitest";
import { bookingInput } from "@/lib/api/schemas";
import { readTicket } from "@/providers";
import type { TextItem } from "../types";
import emailed from "./fixtures/ers-2023-emailed.json";
import printed from "./fixtures/ers-2021-printed.json";
import { parse, seatStatus } from "./parse";
import { irctc } from ".";

describe("IRCTC ticket reader", () => {
  it("reads the emailed layout (label above value)", () => {
    expect(parse(emailed)).toEqual({
      travelDate: "2023-05-15",
      serviceNumber: "14803",
      serviceName: "JSM SBIB EXP",
      reference: "4412345678",
      origin: { name: "JAISALMER", code: "JSM" },
      boardingAt: { name: "JAISALMER", code: "JSM" },
      destination: { name: "SABARMATI BG", code: "SBIB" },
      departureTime: "15:10",
      arrivalTime: "05:30",
      arrivalDayOffset: 1,
      travelClass: "3A",
      travellers: [
        {
          name: "A KUMAR",
          age: 45,
          gender: "M",
          bookingStatus: { raw: "CNF/B5/55/SIDE LOWER", status: "CNF", coach: "B5", seat: "55", seatType: "SIDE LOWER" },
          currentStatus: { raw: "CNF/B5/55/SIDE LOWER", status: "CNF", coach: "B5", seat: "55", seatType: "SIDE LOWER" },
        },
      ],
      details: { quota: "GN", distanceKm: 759, bookedAt: "2023-05-10T12:58:20+05:30", startDate: "2023-05-15" },
    });
  });

  it("reads the browser printed layout (label: value)", () => {
    const ticket = parse(printed);
    expect(ticket).toMatchObject({
      travelDate: "2021-05-04",
      serviceNumber: "03185",
      serviceName: "SDAH JYG SPL",
      reference: "4498765432",
      origin: { name: "SEALDAH", code: "SDAH" },
      boardingAt: { name: "SEALDAH", code: "SDAH" },
      destination: { name: "MADHUBANI", code: "MBI" },
      travelClass: "SL",
      details: { quota: "GN", distanceKm: 592, bookedAt: "2021-04-07T07:33:56+05:30" },
    });
    expect(ticket?.travellers).toEqual([
      expect.objectContaining({ name: "RAVI SHARMA", age: 58, gender: "M", currentStatus: expect.objectContaining({ coach: "S9", seat: "56", seatType: "SIDE UPPER" }) }),
      expect.objectContaining({ name: "ASHA SHARMA", age: 50, gender: "F", currentStatus: expect.objectContaining({ seat: "53", seatType: "MIDDLE" }) }),
    ]);
    // "N.A." times stay empty for the timetable to fill.
    expect(ticket).not.toHaveProperty("departureTime");
    expect(ticket).not.toHaveProperty("arrivalDayOffset");
  });

  it("never reads mobile number, address, fare or transaction id", () => {
    for (const fixture of [emailed, printed]) {
      const text = JSON.stringify(parse(fixture));
      for (const secret of ["9000000000", "Example Road", "1000000000000", "870", "1,090"]) expect(text).not.toContain(secret);
    }
  });

  it("gives fields the API accepts, marked as extracted", () => {
    for (const fixture of [emailed, printed]) {
      const input = readTicket(fixture);
      expect(input?.kind).toBe(irctc.kind);
      expect(input?.fieldSources?.reference).toBe("extracted");
      expect(bookingInput.parse(input)).toBeTruthy();
      expect(irctc.details.parse(input?.details)).toBeTruthy();
    }
  });

  it("leaves invalid values empty", () => {
    const broken = emailed.map((item) =>
      item.str === "4412345678" ? { ...item, str: "12345" } : item.str.startsWith("Departure") ? { ...item, str: "Departure* 15:10 31-Feb-2023" } : item,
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
    ["CNF/B5/55/SIDE LOWER", { status: "CNF", coach: "B5", seat: "55", seatType: "SIDE LOWER" }],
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
