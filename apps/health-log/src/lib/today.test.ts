import { describe, it, expect, afterEach } from "vitest";
import { addDays, today } from "./today";

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

describe("addDays", () => {
  it("moves across month and year ends and leap days", () => {
    expect(addDays("2026-06-15", -10)).toBe("2026-06-05");
    expect(addDays("2026-03-02", -3)).toBe("2026-02-27");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-06-15", 0)).toBe("2026-06-15");
  });
});

describe("today", () => {
  it("returns the local date at 00:30 in UTC+1, not the UTC date", () => {
    process.env["TZ"] = "Africa/Lagos";
    const now = new Date(2026, 5, 15, 0, 30);
    expect(now.toISOString().slice(0, 10)).toBe("2026-06-14");
    expect(today(now)).toBe("2026-06-15");
  });

  it("pads month and day", () => {
    expect(today(new Date(2026, 0, 5, 12, 0))).toBe("2026-01-05");
  });

  it("handles the last day of the year", () => {
    expect(today(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });

  it("defaults to the current time", () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
