/**
 * Property 8: Concurrent note edits both survive.
 *
 * Validates: Requirements 5.4
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { editVisit, recordVisit } from "./actions";
import { registerPatient } from "../patients/actions";
import { syncAll, syncWithReordering, withPhones } from "../../test-support/phones";

const SEPARATOR = " | ";
const part = fc.string({ unit: fc.constantFrom("a", "b", "c", "x", "y", " ", "1", "é"), maxLength: 12 });
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 8: concurrent note edits both survive", () => {
  it("two phones editing different parts of the notes offline both keep their edits", async () => {
    await fc.assert(
      fc.asyncProperty(part, part, part, part, fc.array(deliveryArb, { maxLength: 30 }), (left, right, newLeft, newRight, deliveries) =>
        withPhones(2, (room, phones) => {
          const [a, b] = [phones[0]!, phones[1]!];
          const patient = registerPatient(a.space, { fullName: "Ada", village: "V", worker: "Ada" });
          if (!patient.ok) throw new Error(patient.error);
          const base = left + SEPARATOR + right;
          const visit = recordVisit(a.space, { patientId: patient.value, place: "home", worker: "Ada", notes: base });
          if (!visit.ok) throw new Error(visit.error);
          syncAll(room, phones);
          for (const p of phones) p.transport.disconnect();

          // Phone A edits the left part, phone B the right part, both offline from the same base.
          expect(editVisit(a.space, visit.value, { notes: newLeft + SEPARATOR + right }, base).ok).toBe(true);
          expect(editVisit(b.space, visit.value, { notes: left + SEPARATOR + newRight }, base).ok).toBe(true);

          syncWithReordering(room, phones, deliveries);

          const expected = newLeft + SEPARATOR + newRight;
          for (const phone of phones) {
            const notes = phone.space.getSnapshot().visits.find((v) => v.id === visit.value)?.notes;
            expect(notes).toBe(expected);
          }
        }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
