/**
 * Property 6: Patients with the same name are never merged.
 *
 * Validates: Requirements 3.2, 3.5
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { registerPatient } from "./actions";
import { findPossibleDuplicates } from "./match";
import { syncWithReordering, withPhones } from "../../test-support/phones";

const ACCENTS: Record<string, string> = { a: "à", e: "é", i: "ì", o: "ò", u: "ù" };

/** A spelling of `base` that normalises to the same key: case, accents and spacing. */
const variant = (base: string) =>
  fc
    .array(fc.record({ upper: fc.boolean(), accent: fc.boolean(), space: fc.constantFrom("", "", " ", "  ") }), {
      minLength: base.length,
      maxLength: base.length,
    })
    .map((opts) =>
      [...base]
        .map((ch, i) => {
          const o = opts[i]!;
          let out = o.accent ? (ACCENTS[ch] ?? ch) : ch;
          if (o.upper) out = out.toUpperCase();
          return out + o.space;
        })
        .join(""),
    );

const registrationArb = fc.record({ name: variant("musa ibrahim"), village: variant("kano") });
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 6: patients with the same name are never merged", () => {
  it("one record per registration, each flagged as a possible duplicate on every phone", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(registrationArb, { minLength: 1, maxLength: 3 }),
        fc.array(registrationArb, { minLength: 1, maxLength: 3 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        (onA, onB, deliveries) =>
          withPhones(2, (room, phones) => {
            const ids = new Set<string>();
            for (const [phone, list] of [
              [phones[0]!, onA],
              [phones[1]!, onB],
            ] as const) {
              for (const reg of list) {
                const r = registerPatient(phone.space, { fullName: reg.name, village: reg.village, worker: "Ada" });
                if (!r.ok) throw new Error(r.error);
                ids.add(r.value);
              }
            }
            expect(ids.size).toBe(onA.length + onB.length);

            syncWithReordering(room, phones, deliveries);

            for (const phone of phones) {
              const patients = phone.space.getSnapshot().patients;
              expect(new Set(patients.map((p) => p.id))).toEqual(ids);
              expect(findPossibleDuplicates(patients)).toEqual(ids);
            }
          }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
