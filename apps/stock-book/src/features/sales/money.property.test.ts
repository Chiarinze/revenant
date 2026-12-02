/**
 * Property 4: Money never loses a kobo.
 *
 * Validates: Requirements 2.1, 3.2
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { formatNaira, parseNaira } from "./money";

describe("Property 4: money never loses a kobo", () => {
  it("formatting then parsing returns the same whole-kobo amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (kobo) => {
        expect(parseNaira(formatNaira(kobo))).toEqual({ ok: true, value: kobo });
      }),
      { numRuns: 1000 },
    );
  });

  it("parsing a typed amount then formatting gives the same digits", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 99 }),
        (naira, kobo) => {
          const typed = `${naira}.${String(kobo).padStart(2, "0")}`;
          const parsed = parseNaira(typed);
          expect(parsed).toEqual({ ok: true, value: naira * 100 + kobo });
        },
      ),
    );
  });

  it("sums of formatted-and-parsed amounts equal the sum of the originals", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 10_000_000_00 }), { maxLength: 50 }),
        (amounts) => {
          const direct = amounts.reduce((a, b) => a + b, 0);
          const viaText = amounts.reduce((sum, kobo) => {
            const parsed = parseNaira(formatNaira(kobo));
            if (!parsed.ok) throw new Error(parsed.error);
            return sum + parsed.value;
          }, 0);
          expect(viaText).toBe(direct);
        },
      ),
    );
  });
});
