import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { EMPTY_VITALS, formatTenths, parseTenths, validateVitals, type Vitals } from "./vitals";

// Property 4: Vitals are exact.
describe("Property 4: vitals are exact", () => {
  it("parseTenths(formatTenths(n)) === n for every integer in range", () => {
    for (let n = 0; n <= 5000; n++) {
      expect(parseTenths(formatTenths(n))).toEqual({ ok: true, value: n });
    }
  });

  it("decimal strings with one decimal place parse to exactly whole * 10 + digit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 0, max: 9 }), (whole, digit) => {
        expect(parseTenths(`${whole}.${digit}`)).toEqual({ ok: true, value: whole * 10 + digit });
      }),
      { numRuns: 500 },
    );
  });

  it("refuses strings with two or more decimal places", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), fc.integer({ min: 10, max: 99999 }), (whole, frac) => {
        expect(parseTenths(`${whole}.${frac}`).ok).toBe(false);
      }),
    );
  });

  const reading = (min: number, max: number) =>
    fc.option(fc.integer({ min: min - 20, max: max + 20 }), { nil: null });

  it("accepts exactly the in-range readings with diastolic lower than systolic", () => {
    fc.assert(
      fc.property(
        reading(300, 450),
        reading(50, 260),
        reading(30, 160),
        reading(20, 250),
        reading(5, 3000),
        (temperatureTenthsC, systolic, diastolic, pulse, weightTenthsKg) => {
          const v: Vitals = { ...EMPTY_VITALS, temperatureTenthsC, systolic, diastolic, pulse, weightTenthsKg };
          const inRange = (n: number | null, min: number, max: number) => n === null || (n >= min && n <= max);
          const expected =
            inRange(temperatureTenthsC, 300, 450) &&
            inRange(systolic, 50, 260) &&
            inRange(diastolic, 30, 160) &&
            inRange(pulse, 20, 250) &&
            inRange(weightTenthsKg, 5, 3000) &&
            (systolic === null || diastolic === null || diastolic < systolic);
          expect(validateVitals(v).ok).toBe(expected);
        },
      ),
      { numRuns: 1000 },
    );
  });
});
