import { describe, it, expect } from "vitest";
import { isLowStock, needsStockCheck, todayTotals } from "./totals";

// Local-time dates, because "today" is the device's local day.
const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) =>
  new Date(y, m - 1, d, h, min, s, ms).getTime();

const now = at(2026, 6, 15, 14, 30);

describe("todayTotals", () => {
  it("returns zero for an empty list", () => {
    expect(todayTotals([], now)).toEqual({ totalKobo: 0, count: 0 });
  });

  it("sums quantity × price for today's sales", () => {
    const sales = [
      { quantity: 2, priceKobo: 150000, soldAt: at(2026, 6, 15, 9) },
      { quantity: 1, priceKobo: 5050, soldAt: at(2026, 6, 15, 13) },
    ];
    expect(todayTotals(sales, now)).toEqual({ totalKobo: 305050, count: 2 });
  });

  it("includes the first and last millisecond of the local day", () => {
    const sales = [
      { quantity: 1, priceKobo: 100, soldAt: at(2026, 6, 15, 0, 0, 0, 0) },
      { quantity: 1, priceKobo: 200, soldAt: at(2026, 6, 15, 23, 59, 59, 999) },
    ];
    expect(todayTotals(sales, now)).toEqual({ totalKobo: 300, count: 2 });
  });

  it("excludes yesterday's last millisecond and tomorrow's first", () => {
    const sales = [
      { quantity: 1, priceKobo: 100, soldAt: at(2026, 6, 14, 23, 59, 59, 999) },
      { quantity: 1, priceKobo: 200, soldAt: at(2026, 6, 16, 0, 0, 0, 0) },
    ];
    expect(todayTotals(sales, now)).toEqual({ totalKobo: 0, count: 0 });
  });

  it("uses the day of `now`, not the current real day", () => {
    const sales = [{ quantity: 3, priceKobo: 100, soldAt: at(2026, 1, 1, 12) }];
    expect(todayTotals(sales, at(2026, 1, 1, 8))).toEqual({ totalKobo: 300, count: 1 });
  });

  it("handles a day that is not 24 hours long (month and year ends)", () => {
    const sales = [{ quantity: 1, priceKobo: 100, soldAt: at(2026, 12, 31, 23, 59) }];
    expect(todayTotals(sales, at(2026, 12, 31, 1))).toEqual({ totalKobo: 100, count: 1 });
    expect(todayTotals(sales, at(2027, 1, 1, 1))).toEqual({ totalKobo: 0, count: 0 });
  });
});

describe("isLowStock", () => {
  it("is true at the level and below it", () => {
    expect(isLowStock({ stock: 5, lowStockAt: 5 })).toBe(true);
    expect(isLowStock({ stock: 2, lowStockAt: 5 })).toBe(true);
  });
  it("is false above the level", () => {
    expect(isLowStock({ stock: 6, lowStockAt: 5 })).toBe(false);
  });
  it("defaults the level to 3", () => {
    expect(isLowStock({ stock: 3 })).toBe(true);
    expect(isLowStock({ stock: 4 })).toBe(false);
    expect(isLowStock({ stock: 3, lowStockAt: undefined })).toBe(true);
  });
  it("respects a level of zero", () => {
    expect(isLowStock({ stock: 1, lowStockAt: 0 })).toBe(false);
    expect(isLowStock({ stock: 0, lowStockAt: 0 })).toBe(true);
  });
  it("is true for negative stock", () => {
    expect(isLowStock({ stock: -2, lowStockAt: 3 })).toBe(true);
  });
});

describe("needsStockCheck", () => {
  it("is true only when stock is below zero", () => {
    expect(needsStockCheck({ stock: -1 })).toBe(true);
    expect(needsStockCheck({ stock: 0 })).toBe(false);
    expect(needsStockCheck({ stock: 7 })).toBe(false);
  });
});
