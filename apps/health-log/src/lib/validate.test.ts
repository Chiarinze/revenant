import { describe, it, expect } from "vitest";
import { isValidDate, optionalDate, requireText, requireWorker } from "./validate";

describe("isValidDate", () => {
  it("accepts real dates, including 29 February in a leap year", () => {
    expect(isValidDate("2026-06-15")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true);
  });
  it("refuses impossible dates and other formats", () => {
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("2026-6-5")).toBe(false);
    expect(isValidDate("15/06/2026")).toBe(false);
    expect(isValidDate("")).toBe(false);
  });
});

describe("requireWorker and requireText", () => {
  it("trim and refuse blanks", () => {
    expect(requireWorker("  Ada ")).toEqual({ ok: true, value: "Ada" });
    expect(requireWorker("  ").ok).toBe(false);
    expect(requireText(" x ", "m")).toEqual({ ok: true, value: "x" });
    expect(requireText("", "Say it.")).toEqual({ ok: false, error: "Say it." });
  });
});

describe("optionalDate", () => {
  it("gives null for empty input and checks anything else", () => {
    expect(optionalDate(null, "Date")).toEqual({ ok: true, value: null });
    expect(optionalDate("  ", "Date")).toEqual({ ok: true, value: null });
    expect(optionalDate("2026-06-15", "Date")).toEqual({ ok: true, value: "2026-06-15" });
    expect(optionalDate("nope", "Date").ok).toBe(false);
  });
});
