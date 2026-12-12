import { afterEach, describe, expect, it, vi } from "vitest";
import { report, scrub } from "./report";

describe("error reports", () => {
  afterEach(() => vi.restoreAllMocks());

  it("removes PNRs, emails, quoted values and query parameters", () => {
    expect(scrub('PNR 4521678903 for "Asha Menon" <asha@example.com>')).toBe("PNR [redacted] for [redacted] [redacted]");
    expect(scrub("Failed query: select 1\\nparams: Asha,4521678903")).toBe("Failed query: select 1\\n[redacted]");
  });

  it("logs the route, not the ids in the path", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    report(new Error('bad value "Asha"'), new Request("http://x/api/v1/bookings/3f2c-77/document?q=Asha"));
    const line = JSON.parse(log.mock.calls[0][0]);
    expect(line).toMatchObject({ method: "GET", route: "/api/v1/bookings/:param/document", name: "Error" });
    expect(log.mock.calls[0][0]).not.toContain("Asha");
  });
});
