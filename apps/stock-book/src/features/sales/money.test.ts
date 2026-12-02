import { describe, it, expect } from "vitest";
import {
  formatNaira,
  parseNaira,
  parseQuantity,
  validatePriceKobo,
  validateQuantity,
} from "./money";

describe("formatNaira", () => {
  it("formats whole naira without decimals", () => {
    expect(formatNaira(125000)).toBe("₦1,250");
    expect(formatNaira(5000000)).toBe("₦50,000");
  });
  it("keeps kobo when they are not zero", () => {
    expect(formatNaira(5000050)).toBe("₦50,000.50");
    expect(formatNaira(125010)).toBe("₦1,250.10");
  });
  it("formats zero", () => {
    expect(formatNaira(0)).toBe("₦0");
  });
  it("pads single-digit kobo", () => {
    expect(formatNaira(5)).toBe("₦0.05");
    expect(formatNaira(100005)).toBe("₦1,000.05");
  });
  it("groups millions", () => {
    expect(formatNaira(123456789000)).toBe("₦1,234,567,890");
  });
  it("formats negative amounts", () => {
    expect(formatNaira(-250)).toBe("-₦2.50");
  });
  it("rejects fractional kobo", () => {
    expect(() => formatNaira(1.5)).toThrow();
  });
});

describe("parseNaira", () => {
  it.each([
    ["1250", 125000],
    ["1,250", 125000],
    ["₦1,250.00", 125000],
    ["1250.5", 125050],
    ["0.07", 7],
    [" 10 ", 1000],
    ["0", 0],
  ])("parses %s", (input, kobo) => {
    expect(parseNaira(input)).toEqual({ ok: true, value: kobo });
  });

  it("does not lose kobo to floating point (19.99 and 1.15)", () => {
    expect(parseNaira("19.99")).toEqual({ ok: true, value: 1999 });
    expect(parseNaira("1.15")).toEqual({ ok: true, value: 115 });
  });

  it.each(["", "   ", "abc", "-5", "1.234", "1.2.3", "12e3", "₦", "1 000", ".5"])(
    "rejects %j",
    (input) => {
      expect(parseNaira(input).ok).toBe(false);
    },
  );

  it("rejects amounts too large to add exactly", () => {
    expect(parseNaira("99999999999999999999").ok).toBe(false);
  });
});

describe("validateQuantity", () => {
  it("accepts whole numbers of 1 or more", () => {
    expect(validateQuantity(1)).toEqual({ ok: true, value: 1 });
    expect(validateQuantity(40)).toEqual({ ok: true, value: 40 });
  });
  it.each([0, -1, 1.5, NaN, Infinity])("rejects %s", (n) => {
    expect(validateQuantity(n).ok).toBe(false);
  });
});

describe("validatePriceKobo", () => {
  it("accepts zero and positive whole kobo", () => {
    expect(validatePriceKobo(0)).toEqual({ ok: true, value: 0 });
    expect(validatePriceKobo(125000)).toEqual({ ok: true, value: 125000 });
  });
  it.each([-1, 0.5, NaN, Infinity])("rejects %s", (n) => {
    expect(validatePriceKobo(n).ok).toBe(false);
  });
});

describe("parseQuantity", () => {
  it("reads typed whole numbers", () => {
    expect(parseQuantity(" 12 ")).toEqual({ ok: true, value: 12 });
  });
  it.each(["", "0", "1.5", "-2", "two"])("rejects %j", (input) => {
    expect(parseQuantity(input).ok).toBe(false);
  });
});
