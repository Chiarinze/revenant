import { describe, it, expect } from "vitest";
import { estimatedBirthYear, formatAge } from "./age";

describe("estimatedBirthYear", () => {
  it("subtracts the age from the current year", () => {
    expect(estimatedBirthYear(34, "2026-06-15")).toBe(1992);
    expect(estimatedBirthYear(0, "2026-01-01")).toBe(2026);
  });
});

describe("formatAge", () => {
  const exact = { birthYear: null, ageEstimated: false };
  it("counts whole years from a birth date, before and after the birthday", () => {
    expect(formatAge({ ...exact, birthDate: "1990-06-15" }, "2026-06-15")).toBe("36 years");
    expect(formatAge({ ...exact, birthDate: "1990-06-16" }, "2026-06-15")).toBe("35 years");
  });
  it("says 'about' when the age is estimated", () => {
    expect(formatAge({ birthDate: null, birthYear: 1992, ageEstimated: true }, "2026-06-15")).toBe("about 34 years");
  });
  it("uses the singular for 1 year", () => {
    expect(formatAge({ ...exact, birthDate: "2025-01-01" }, "2026-06-15")).toBe("1 year");
  });
  it("handles babies and future dates", () => {
    expect(formatAge({ ...exact, birthDate: "2026-03-01" }, "2026-06-15")).toBe("under 1 year");
    expect(formatAge({ ...exact, birthDate: "2027-01-01" }, "2026-06-15")).toBe("under 1 year");
  });
  it("says so when no age was recorded", () => {
    expect(formatAge({ birthDate: null, birthYear: null, ageEstimated: false }, "2026-06-15")).toBe("age not recorded");
  });
});
