import { describe, it, expect } from "vitest";
import { abnormalVitals, EMPTY_VITALS, formatTenths, parseTenths, parseWhole, validateVitals } from "./vitals";

const v = (patch: Partial<typeof EMPTY_VITALS>) => ({ ...EMPTY_VITALS, ...patch });

describe("parseTenths", () => {
  it("parses one decimal place exactly", () => {
    expect(parseTenths("37.5")).toEqual({ ok: true, value: 375 });
    expect(parseTenths("0.5")).toEqual({ ok: true, value: 5 });
    expect(parseTenths("36.6")).toEqual({ ok: true, value: 366 });
    expect(parseTenths("1.1")).toEqual({ ok: true, value: 11 });
  });
  it("parses whole numbers and trims spaces", () => {
    expect(parseTenths("37")).toEqual({ ok: true, value: 370 });
    expect(parseTenths(" 38.0 ")).toEqual({ ok: true, value: 380 });
  });
  it("refuses two decimal places, letters and empty input", () => {
    expect(parseTenths("37.55").ok).toBe(false);
    expect(parseTenths("abc").ok).toBe(false);
    expect(parseTenths("").ok).toBe(false);
    expect(parseTenths("   ").ok).toBe(false);
    expect(parseTenths("-1").ok).toBe(false);
    expect(parseTenths("37.").ok).toBe(false);
    expect(parseTenths("3,5").ok).toBe(false);
    expect(parseTenths("1e2").ok).toBe(false);
  });
  it("gives a message when it refuses", () => {
    const r = parseTenths("37.55");
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });
});

describe("parseWhole", () => {
  it("reads pulse 72 as 72 and systolic 120 as 120", () => {
    expect(parseWhole("72")).toEqual({ ok: true, value: 72 });
    expect(parseWhole("120")).toEqual({ ok: true, value: 120 });
    expect(parseWhole(" 80 ")).toEqual({ ok: true, value: 80 });
  });
  it("refuses a decimal pulse such as 72.5, and other non-digit input", () => {
    const r = parseWhole("72.5");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    for (const bad of ["72.", "7 2", "-72", "1e2", "abc", "", "  ", "72,5"]) {
      expect(parseWhole(bad).ok).toBe(false);
    }
  });
});

describe("formatTenths", () => {
  it("always shows one decimal place", () => {
    expect(formatTenths(375)).toBe("37.5");
    expect(formatTenths(300)).toBe("30.0");
    expect(formatTenths(5)).toBe("0.5");
  });
});

describe("validateVitals", () => {
  it("accepts no readings at all", () => {
    expect(validateVitals(EMPTY_VITALS).ok).toBe(true);
  });
  it("accepts temperature 30.0 and 45.0, refuses 29.9 and 45.1", () => {
    expect(validateVitals(v({ temperatureTenthsC: 300 })).ok).toBe(true);
    expect(validateVitals(v({ temperatureTenthsC: 450 })).ok).toBe(true);
    expect(validateVitals(v({ temperatureTenthsC: 299 })).ok).toBe(false);
    expect(validateVitals(v({ temperatureTenthsC: 451 })).ok).toBe(false);
  });
  it("checks systolic, diastolic and pulse boundaries", () => {
    expect(validateVitals(v({ systolic: 50 })).ok).toBe(true);
    expect(validateVitals(v({ systolic: 49 })).ok).toBe(false);
    expect(validateVitals(v({ systolic: 260 })).ok).toBe(true);
    expect(validateVitals(v({ systolic: 261 })).ok).toBe(false);
    expect(validateVitals(v({ diastolic: 30 })).ok).toBe(true);
    expect(validateVitals(v({ diastolic: 29 })).ok).toBe(false);
    expect(validateVitals(v({ diastolic: 160 })).ok).toBe(true);
    expect(validateVitals(v({ diastolic: 161 })).ok).toBe(false);
    expect(validateVitals(v({ pulse: 20 })).ok).toBe(true);
    expect(validateVitals(v({ pulse: 19 })).ok).toBe(false);
    expect(validateVitals(v({ pulse: 250 })).ok).toBe(true);
    expect(validateVitals(v({ pulse: 251 })).ok).toBe(false);
  });
  it("checks weight 0.5 to 300.0 kg", () => {
    expect(validateVitals(v({ weightTenthsKg: 5 })).ok).toBe(true);
    expect(validateVitals(v({ weightTenthsKg: 4 })).ok).toBe(false);
    expect(validateVitals(v({ weightTenthsKg: 3000 })).ok).toBe(true);
    expect(validateVitals(v({ weightTenthsKg: 3001 })).ok).toBe(false);
  });
  it("refuses a diastolic that is not lower than the systolic", () => {
    expect(validateVitals(v({ systolic: 120, diastolic: 80 })).ok).toBe(true);
    expect(validateVitals(v({ systolic: 120, diastolic: 120 })).ok).toBe(false);
    expect(validateVitals(v({ systolic: 90, diastolic: 100 })).ok).toBe(false);
  });
  it("does not compare blood pressure when only one number was taken", () => {
    expect(validateVitals(v({ systolic: 120 })).ok).toBe(true);
    expect(validateVitals(v({ diastolic: 80 })).ok).toBe(true);
  });
  it("names the value to check", () => {
    const t = validateVitals(v({ temperatureTenthsC: 460 }));
    expect(!t.ok && t.error).toMatch(/Temperature/);
    const p = validateVitals(v({ pulse: 300 }));
    expect(!p.ok && p.error).toMatch(/Pulse/);
    const bp = validateVitals(v({ systolic: 100, diastolic: 100 }));
    expect(!bp.ok && bp.error).toMatch(/blood pressure/);
  });
  it("refuses non-integers", () => {
    expect(validateVitals(v({ pulse: 72.5 })).ok).toBe(false);
  });
});

describe("abnormalVitals", () => {
  it("highlights temperature from 38.0, not 37.9", () => {
    expect(abnormalVitals(v({ temperatureTenthsC: 380 })).has("temperatureTenthsC")).toBe(true);
    expect(abnormalVitals(v({ temperatureTenthsC: 379 })).has("temperatureTenthsC")).toBe(false);
  });
  it("highlights systolic from 140 and diastolic from 90", () => {
    expect(abnormalVitals(v({ systolic: 140 })).has("systolic")).toBe(true);
    expect(abnormalVitals(v({ systolic: 139 })).has("systolic")).toBe(false);
    expect(abnormalVitals(v({ diastolic: 90 })).has("diastolic")).toBe(true);
    expect(abnormalVitals(v({ diastolic: 89 })).has("diastolic")).toBe(false);
  });
  it("highlights pulse above 100 only", () => {
    expect(abnormalVitals(v({ pulse: 101 })).has("pulse")).toBe(true);
    expect(abnormalVitals(v({ pulse: 100 })).has("pulse")).toBe(false);
  });
  it("flags nothing for missing readings or weight", () => {
    expect(abnormalVitals(EMPTY_VITALS).size).toBe(0);
    expect(abnormalVitals(v({ weightTenthsKg: 3000 })).size).toBe(0);
  });
});
