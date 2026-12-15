import { randomUUID } from "node:crypto";
import { type Page, expect, test as base } from "@playwright/test";

/** Calendar date in India, `days` from today. */
export function day(days: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
}

/** "Sunday 20 December 2026", as the calendar's day buttons start their names. */
export const longDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date)).replace(",", "");

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

/** Trips relative to today: two in two days (one with a PDF), one later, and one in the past. */
export const trips = {
  rajdhani: {
    kind: "rail.in.irctc",
    travelDate: day(2),
    serviceNumber: "12951",
    serviceName: "Mumbai Rajdhani",
    reference: "4521678903",
    origin: { code: "MMCT", name: "Mumbai Central" },
    destination: { code: "NDLS", name: "New Delhi" },
    departureTime: "16:35",
    arrivalTime: "08:32",
    arrivalDayOffset: 1,
    travelClass: "3A",
    // Enough people that the ticket has to scroll, even on a large screen.
    travellers: ["Test Passenger", "Second Passenger", "Third Passenger", "Fourth Passenger", "Fifth Passenger", "Sixth Passenger"].map((name, i) => ({
      name,
      age: 30 + i,
      gender: i % 2 ? "M" : "F",
      currentStatus: { raw: `CNF/B4/${23 + i}/LOWER`, status: "CNF", coach: "B4", seat: String(23 + i), seatType: "LOWER" },
    })),
  },
  intercity: {
    kind: "rail.in.irctc",
    travelDate: day(2),
    serviceNumber: "19033",
    reference: "4521678906",
    origin: { code: "ADI", name: "Ahmedabad Jn" },
    destination: { code: "BRC", name: "Vadodara Jn" },
    departureTime: "13:10",
    arrivalTime: "15:05",
    travelClass: "2S",
    travellers: [{ name: "Test Passenger", age: 34, gender: "F", currentStatus: { raw: "WL/3", status: "WL", waitlistNumber: 3 } }],
  },
  later: {
    kind: "rail.in.irctc",
    travelDate: day(5),
    serviceNumber: "12009",
    reference: "4521678907",
    origin: { code: "MMCT", name: "Mumbai Central" },
    destination: { code: "ADI", name: "Ahmedabad Jn" },
    departureTime: "06:20",
    arrivalTime: "12:45",
    travelClass: "CC",
    travellers: [{ name: "Test Passenger", age: 34, gender: "F", currentStatus: { raw: "CNF/C2/40", status: "CNF", coach: "C2", seat: "40" } }],
  },
  past: {
    kind: "rail.in.irctc",
    travelDate: day(-10),
    serviceNumber: "12627",
    reference: "4521678908",
    origin: { code: "SBC", name: "Ksr Bengaluru" },
    destination: { code: "NDLS", name: "New Delhi" },
    departureTime: "20:00",
    travelClass: "2A",
    travellers: [{ name: "Test Passenger", age: 34, gender: "F", currentStatus: { raw: "CNF/A1/12", status: "CNF" } }],
  },
};

/** Signs a new user up and gives them the trips above, with a PDF on the Rajdhani ticket. */
async function seed(page: Page) {
  const name = `e2e${randomUUID().slice(0, 8)}`;
  const auth = await page.request.post("/api/auth/sign-up/email", {
    data: { email: `${name}@dev.local`, password: "password123", name },
    headers: { origin: new URL(page.url() === "about:blank" ? "http://localhost:3100" : page.url()).origin },
  });
  expect(auth.ok(), await auth.text()).toBe(true);
  for (const [key, trip] of Object.entries(trips)) {
    const id = randomUUID();
    const put = await page.request.put(`/api/v1/bookings/${id}`, { data: trip });
    expect(put.status(), await put.text()).toBe(201);
    if (key !== "rajdhani") continue;
    const sha256 = (await import("node:crypto")).createHash("sha256").update(PDF).digest("hex");
    const plan = await (await page.request.post(`/api/v1/bookings/${id}/document/upload-url`, { data: { sha256, sizeBytes: PDF.length } })).json();
    const upload = await page.request.put(plan.url, { headers: plan.headers, data: PDF });
    expect(upload.ok()).toBe(true);
    expect((await page.request.post(`/api/v1/bookings/${id}/document/complete`, { data: { sha256 } })).ok()).toBe(true);
  }
}

/** Nothing is left blocking the page: an open panel must never stop taps and scrolls elsewhere. */
export async function expectUsable(page: Page) {
  expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none");
}

/**
 * `app`: a signed-in page with trips, open on the Calendar. Fails the test on any uncaught error in
 * the page, and checks the page still takes taps at the end.
 */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, run) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await seed(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Add ticket/i }).first()).toBeVisible();
    await expect(page.getByText(/Synced|Up to date/).first()).toBeVisible();
    await run(page);
    await expectUsable(page);
    expect(errors).toEqual([]);
  },
});

export { expect };
