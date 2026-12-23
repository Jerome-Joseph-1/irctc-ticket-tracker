import type { Page } from "@playwright/test";
import { day, expect, expectUsable, longDate, test } from "./app";

const mobile = () => test.info().project.name === "mobile";

/** The tab bar or sidebar button for a screen. The sidebar adds a count to Trips. */
const go = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name: new RegExp(`^${name}( \\d+)?$`) }).click();

/** A trip in a list, not the sidebar's next-trip card. */
const tripRow = (page: Page, route: string) => page.getByRole("button", { name: new RegExp(`^(?!Next trip).*${route}`) });

const dayButton = (page: Page, offset: number) => page.getByRole("button", { name: new RegExp(`^${longDate(day(offset))}`) }).first();

/** A finger drag on a phone, as real touch events. */
async function swipe(page: Page, x: number, y: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at === undefined ? [] : [{ x, y: at }] });
  await touch("touchStart", y);
  for (let i = 1; i <= 12; i++) await touch("touchMove", y + (dy * i) / 12);
  await touch("touchEnd");
  await cdp.detach();
}

/** The largest scrollable area on screen scrolls by wheel on desktop and by finger on a phone. */
async function expectScrolls(page: Page) {
  const find = () =>
    page.evaluate(() => {
      const centre = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      // Scrollable, and on top where a finger would land on it.
      const areas = [...document.querySelectorAll<HTMLElement>("*")].filter((e) => {
        const { x, y } = centre(e);
        return e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.contains(document.elementFromPoint(x, y));
      });
      const area = areas.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
      if (!area) return null;
      area.dataset.e2eScroll = "";
      return centre(area);
    });
  await expect.poll(find, { message: "a scrollable area" }).not.toBeNull();
  const box = (await find())!;
  if (mobile()) await swipe(page, box.x, box.y + 100, -200);
  else {
    await page.mouse.move(box.x, box.y);
    await page.mouse.wheel(0, 300);
  }
  await expect.poll(() => page.locator("[data-e2e-scroll]").evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
}

/** On the ticket screen: it scrolls, Edit opens and closes, and Open Ticket opens the PDF. */
async function checkTicket(page: Page) {
  await expect(page.getByRole("heading", { name: /Mumbai Central → New Delhi/ }).first()).toBeVisible();
  await expect(page.getByText("Test Passenger").first()).toBeVisible();
  // Coach position from the timetable, with the travellers' coach counted from the engine.
  await expect(page.getByText("B4 is coach 6 from the engine.", { exact: false }).first()).toBeVisible();
  // Arrival and departure at a stop on the way.
  await expect(page.getByText("21:06", { exact: true })).toBeVisible();
  await expect(page.getByText("21:16", { exact: true })).toBeVisible();
  await expectUsable(page);
  // A short laptop screen, so the desktop ticket has to scroll too.
  const size = page.viewportSize()!;
  if (!mobile()) await page.setViewportSize({ width: size.width, height: 560 });
  await expectScrolls(page);
  await page.setViewportSize(size);

  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // Headless Chromium has no PDF viewer: the new tab asking for the PDF, from the device or storage, is the PDF opening.
  const pdf = page.context().waitForEvent("request", (request) => /^blob:|X-Amz-Signature/.test(request.url()));
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open Ticket" }).first().click();
  expect((await pdf).frame().page()).toBe(await popup);
  await (await popup).close();
}

test.describe("Calendar", () => {
  test("a day shows its trips, and a trip opens its ticket", async ({ app: page }) => {
    await dayButton(page, 2).click();
    if (mobile()) {
      await expect(page.getByRole("button", { name: /Ahmedabad Jn → Vadodara Jn/ })).toBeVisible();
      await expectUsable(page);
      await page.getByRole("button", { name: /Mumbai Central → New Delhi/ }).first().click();
    } else {
      // The date opens its Day view, where the trip is a block on the timeline.
      await expect(page.getByRole("heading", { name: longDate(day(2)).replace(/^\w+ /, "") })).toBeVisible();
      await page.getByRole("button", { name: /Mumbai Central → New Delhi/ }).filter({ hasText: "16:35" }).first().click();
    }
    await checkTicket(page);
  });

  test("every calendar view shows the trips", async ({ app: page }) => {
    for (const view of ["Day", "3 Days", "Week", "Year", "Month"]) {
      await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: view, exact: true }).click();
      await expect(page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: view, exact: true })).toHaveAttribute("aria-pressed", "true");
      await expectUsable(page);
    }
    await expect(dayButton(page, 2)).toBeVisible();
  });

  test("the day panel closes with a swipe down from its list", async ({ app: page }) => {
    test.skip(!mobile(), "touch only");
    await dayButton(page, 2).click();
    const row = page.getByRole("button", { name: /Ahmedabad Jn → Vadodara Jn/ });
    await expect(row).toBeVisible();
    const box = (await row.boundingBox())!;
    await swipe(page, box.x + 40, box.y + 10, 240);
    await expect(row).toBeHidden();
    await expectUsable(page);
    // The swipe did not count as a tap on the trip.
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeHidden();
  });
});

test.describe("Trips", () => {
  test("lists upcoming trips, filters them, and opens one", async ({ app: page }) => {
    await go(page, "Trips");
    await expect(tripRow(page, "Ahmedabad Jn → Vadodara Jn")).toBeVisible();
    await expect(tripRow(page, "Mumbai Central → Ahmedabad Jn")).toBeVisible();
    await page.getByLabel("Search by train, station or PNR").fill("12951");
    await expect(tripRow(page, "Ahmedabad Jn → Vadodara Jn")).toBeHidden();
    await tripRow(page, "Mumbai Central → New Delhi").click();
    await checkTicket(page);
  });
});

test.describe("Schedules", () => {
  test("finds a train by number and shows its stops", async ({ app: page }) => {
    await go(page, "Schedules");
    await page.getByLabel("Train number or name", { exact: true }).fill("12951");
    await page.getByRole("button", { name: /12951/ }).first().click();
    await expect(page.getByText("Ratlam Jn")).toBeVisible();
    await expect(page.getByRole("list", { name: "Coach position" })).toBeVisible();
    await expectUsable(page);
  });

  test("finds the trains between two stations", async ({ app: page }) => {
    await go(page, "Schedules");
    await page.getByRole("button", { name: "Between stations" }).click();
    await page.getByLabel("From station").fill("surat");
    await page.getByRole("button", { name: /Surat/ }).click();
    await page.getByLabel("To station").fill("new delhi");
    await page.getByRole("button", { name: /New Delhi/ }).click();
    await page.getByRole("button", { name: /12951/ }).first().click();
    await expect(page.getByText("Vadodara Jn", { exact: true })).toBeVisible();
    // Arrival and departure at the station searched from.
    await expect(page.getByText("19:43", { exact: true })).toBeVisible();
    await expect(page.getByText("19:48", { exact: true })).toBeVisible();
    await expectUsable(page);
  });
});

test.describe("Route map", () => {
  // Without the background map: the route comes from the app's own server.
  test.beforeEach(({ page }) => page.route("https://tiles.openfreemap.org/**", (route) => route.abort()));

  test("opens from a ticket, zooms and closes", async ({ app: page }) => {
    await go(page, "Trips");
    await tripRow(page, "Mumbai Central → New Delhi").first().click();
    await page.getByRole("button", { name: "Route map" }).click();
    const map = page.getByRole("dialog", { name: /12951/ });
    await expect(map.getByRole("region", { name: "Map" })).toBeVisible();
    await expect(map.getByText("While the train runs, a dot shows", { exact: false })).toBeVisible();
    await map.getByRole("button", { name: "Zoom in" }).click();
    await map.getByRole("button", { name: "Zoom out" }).click();
    await map.getByRole("button", { name: "Close" }).click();
    await expect(map).toBeHidden();
    await expectUsable(page);
  });

  test("shows where a running train should be now", async ({ app: page }) => {
    await go(page, "Schedules");
    await page.getByLabel("Train number or name", { exact: true }).fill("12951");
    await page.getByRole("button", { name: /12951/ }).first().click();
    await page.clock.setFixedTime(`${day(0)}T20:27:00+05:30`);
    await page.getByRole("button", { name: "Route map" }).click();
    await expect(page.getByText("Now between Surat and Vadodara Jn.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Estimated position of the train" })).toBeInViewport();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});

test.describe("Archive", () => {
  test("shows past trips and opens one", async ({ app: page }) => {
    await go(page, "Archive");
    const past = page.getByRole("button", { name: /Ksr Bengaluru → New Delhi/ }).first();
    await expect(past).toBeVisible();
    await expect(page.getByText(/Mumbai Central → New Delhi/)).toBeHidden();
    await past.click();
    await expect(page.getByRole("heading", { name: /Ksr Bengaluru → New Delhi/ }).first()).toBeVisible();
    await expectUsable(page);
  });
});

test.describe("Settings", () => {
  test("shows the account and syncs", async ({ app: page }) => {
    await go(page, "Settings");
    await expect(page.getByText(/@dev\.local/)).toBeVisible();
    await page.getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByText("Last synced")).toBeVisible();
    await expectUsable(page);
  });
});

test.describe("Add ticket", () => {
  test("opens and closes", async ({ app: page }) => {
    await page.getByRole("button", { name: /Add ticket/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose PDF" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expectUsable(page);
  });

  test("a ticket without a PDF takes times, and an edit changes them", async ({ app: page }) => {
    await page.getByRole("button", { name: /Add ticket/i }).first().click();
    await page.getByRole("button", { name: "Add without a PDF" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Train").fill("22222");
    await form.getByLabel("From").fill("Pune Jn (PUNE)");
    await form.getByLabel("To").fill("Nagpur (NGP)");
    await form.getByLabel("Departs").fill("07:15");
    await expect(form.getByLabel("Arrives on")).toBeDisabled();
    await form.getByLabel("Arrives", { exact: true }).fill("09:40");
    await form.getByLabel("Arrives on").selectOption("Next day");
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Ticket added")).toBeVisible();

    // The new ticket opens.
    await expect(page.getByRole("heading", { name: /Pune Jn → Nagpur/ }).first()).toBeVisible();
    await expect(page.getByText("07:15").first()).toBeVisible();
    await expect(page.getByText("09:40").first()).toBeVisible();

    await page.getByRole("button", { name: "Edit", exact: true }).first().click();
    await expect(form.getByLabel("Departs")).toHaveValue("07:15");
    await expect(form.getByLabel("Arrives on")).toHaveValue("1");
    await form.getByLabel("Departs").fill("08:05");
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("08:05").first()).toBeVisible();
    await expect(page.getByText("07:15")).toHaveCount(0);
  });
});
