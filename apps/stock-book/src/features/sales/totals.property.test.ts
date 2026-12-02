/**
 * Property 3: Today's total is derived and exact.
 *
 * Validates: Requirements 3.5
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { todayTotals } from "./totals";

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
const DAY_START = new Date(2026, 5, 15).getTime();
const DAY_END = new Date(2026, 5, 16).getTime();
const HOUR = 3_600_000;

const saleArb = fc.record({
  id: fc.uuid(),
  quantity: fc.integer({ min: 1, max: 500 }),
  priceKobo: fc.integer({ min: 0, max: 50_000_000 }),
  // Mostly around today, with sales from the days either side.
  soldAt: fc.integer({ min: DAY_START - 30 * HOUR, max: DAY_END + 30 * HOUR }),
});
type Sale = typeof saleArb extends fc.Arbitrary<infer T> ? T : never;

/** The expected answer, written the plain way. */
function expected(sales: readonly Sale[]): { totalKobo: number; count: number } {
  const today = sales.filter((s) => s.soldAt >= DAY_START && s.soldAt < DAY_END);
  return {
    totalKobo: today.reduce((sum, s) => sum + s.quantity * s.priceKobo, 0),
    count: today.length,
  };
}

/** What every phone ends with: each sale once, whatever order and repeats it arrived in. */
function mergeById(...lists: Sale[][]): Sale[] {
  const byId = new Map<string, Sale>();
  for (const list of lists) for (const sale of list) byId.set(sale.id, sale);
  return [...byId.values()];
}

describe("Property 3: today's total is derived and exact", () => {
  it("equals the sum of quantity × price of today's sales, in whole kobo", () => {
    fc.assert(
      fc.property(fc.array(saleArb, { maxLength: 60 }), (sales) => {
        const result = todayTotals(sales, NOW);
        expect(result).toEqual(expected(sales));
        expect(Number.isSafeInteger(result.totalKobo)).toBe(true);
      }),
    );
  });

  it("is the same in any order", () => {
    fc.assert(
      fc.property(
        fc.array(saleArb, { maxLength: 60 }).chain((sales) =>
          fc.tuple(fc.constant(sales), fc.shuffledSubarray(sales, { minLength: sales.length })),
        ),
        ([sales, shuffled]) => {
          expect(todayTotals(shuffled, NOW)).toEqual(todayTotals(sales, NOW));
        },
      ),
    );
  });

  it("is the same when two phones' lists are merged in any grouping with repeats", () => {
    fc.assert(
      fc.property(
        fc.array(saleArb, { maxLength: 40 }),
        fc.array(saleArb, { maxLength: 40 }),
        fc.nat(),
        (phoneA, phoneB, cut) => {
          const all = [...phoneA, ...phoneB];
          const split = all.length === 0 ? 0 : cut % (all.length + 1);
          const regrouped = mergeById(all.slice(split), all.slice(0, split), phoneA);
          expect(todayTotals(regrouped, NOW)).toEqual(expected(all));
          expect(todayTotals(mergeById(phoneB, phoneA, phoneB), NOW)).toEqual(expected(all));
        },
      ),
    );
  });
});
