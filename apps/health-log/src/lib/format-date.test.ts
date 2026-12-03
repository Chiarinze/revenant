import { describe, it, expect, afterEach } from "vitest";
import { formatDate } from "./format-date";

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

describe("formatDate", () => {
  it("shows day, short month and year", () => {
    expect(formatDate("2026-11-23")).toBe("23 Nov 2026");
    expect(formatDate("2026-01-05")).toBe("5 Jan 2026");
    expect(formatDate("2028-02-29")).toBe("29 Feb 2028");
    expect(formatDate("2026-12-31")).toBe("31 Dec 2026");
  });

  it("gives the same text in any time zone", () => {
    for (const tz of ["Africa/Lagos", "Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
      process.env["TZ"] = tz;
      expect(formatDate("2026-11-23")).toBe("23 Nov 2026");
    }
  });

  it("returns text that is not a date unchanged", () => {
    expect(formatDate("")).toBe("");
    expect(formatDate("soon")).toBe("soon");
    expect(formatDate("2026-13-01")).toBe("2026-13-01");
  });
});
