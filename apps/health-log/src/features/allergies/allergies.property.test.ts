/**
 * Property 1: Allergies are never lost.
 *
 * Validates: Requirements 4.2
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { addAllergy, type Severity } from "./actions";
import { registerPatient } from "../patients/actions";
import { syncAll, syncWithReordering, withPhones } from "../../test-support/phones";

const addArb = fc.record({
  phone: fc.nat(2),
  substance: fc.constantFrom("Penicillin", "Sulfa", "Peanuts", "Chloroquine", "Latex", "Eggs"),
  severity: fc.constantFrom<Severity[]>("mild", "moderate", "severe", "unknown"),
});
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 1: allergies are never lost", () => {
  it("every phone shows exactly the union of allergies added offline", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(addArb, { minLength: 1, maxLength: 10 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        (count, adds, deliveries) =>
          withPhones(count, (room, phones) => {
            const first = phones[0]!;
            const patient = registerPatient(first.space, { fullName: "Ada", village: "V", worker: "Ada" });
            if (!patient.ok) throw new Error(patient.error);
            syncAll(room, phones);
            for (const p of phones) p.transport.disconnect();

            const expected = new Map<string, string>();
            for (const add of adds) {
              const phone = phones[add.phone % count]!;
              const r = addAllergy(phone.space, patient.value, {
                substance: add.substance,
                severity: add.severity,
                worker: `worker-${add.phone % count}`,
              });
              if (!r.ok) throw new Error(r.error);
              expected.set(r.value, add.substance);
            }

            syncWithReordering(room, phones, deliveries);

            const reference = phones[0]!.space.getSnapshot().allergies;
            for (const phone of phones) {
              const allergies = phone.space.getSnapshot().allergies;
              expect(new Map(allergies.map((a) => [a.id, a.substance]))).toEqual(expected);
              expect(allergies.every((a) => a.patientId === patient.value)).toBe(true);
              expect(allergies).toEqual(reference);
            }
          }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
