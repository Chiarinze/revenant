/**
 * Property 3: Entered in error is one-way.
 *
 * Validates: Requirements 4.3, 5.5
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { editVisit, markVisitInError, recordVisit } from "./actions";
import { addAllergy, editAllergy, markAllergyInError } from "../allergies/actions";
import { registerPatient } from "../patients/actions";
import { syncAll, syncWithReordering, withPhones } from "../../test-support/phones";

const correctionArb = fc.record({
  phone: fc.nat(2),
  text: fc.constantFrom("Malaria", "Typhoid", "Flu", "Penicillin", "Sulfa"),
});
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 3: entered in error is one-way", () => {
  it("a record marked in error on any phone is in error everywhere, with one value per field", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.constantFrom("visit", "allergy" as const),
        fc.nat(2),
        fc.array(fc.nat(2), { maxLength: 2 }),
        fc.array(correctionArb, { maxLength: 8 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        (count, kind, marker, extraMarkers, corrections, deliveries) =>
          withPhones(count, (room, phones) => {
            const first = phones[0]!;
            const patient = registerPatient(first.space, { fullName: "Ada", village: "V", worker: "Ada" });
            if (!patient.ok) throw new Error(patient.error);
            const created =
              kind === "visit"
                ? recordVisit(first.space, { patientId: patient.value, place: "home", worker: "Ada" })
                : addAllergy(first.space, patient.value, { substance: "Peanuts", worker: "Ada" });
            if (!created.ok) throw new Error(created.error);
            const id = created.value;
            syncAll(room, phones);
            for (const p of phones) p.transport.disconnect();

            // Offline: one phone (or more) marks it in error, others correct it.
            const markers = new Set([marker % count, ...extraMarkers.map((m) => m % count)]);
            for (const m of markers) {
              const phone = phones[m]!;
              const r =
                kind === "visit"
                  ? markVisitInError(phone.space, id, `reason-${m}`, `worker-${m}`)
                  : markAllergyInError(phone.space, id, `reason-${m}`, `worker-${m}`);
              expect(r.ok).toBe(true);
            }
            for (const c of corrections) {
              const phone = phones[c.phone % count]!;
              const r =
                kind === "visit"
                  ? editVisit(phone.space, id, { diagnosis: c.text })
                  : editAllergy(phone.space, id, { substance: c.text });
              // Refused on a phone that already marked it, accepted elsewhere.
              expect(r.ok).toBe(!markers.has(c.phone % count));
            }

            syncWithReordering(room, phones, deliveries);

            const records = phones.map((p) => {
              const snap = p.space.getSnapshot();
              const list = kind === "visit" ? snap.visits : snap.allergies;
              const record = list.find((r) => r.id === id);
              if (record === undefined) throw new Error("record missing");
              return record;
            });
            for (const record of records) {
              expect(record.errorBy).not.toBeNull();
              expect(record.errorReason).not.toBeNull();
              expect(record).toEqual(records[0]);
            }
            // Never removed.
            for (const p of phones) {
              const snap = p.space.getSnapshot();
              expect((kind === "visit" ? snap.visits : snap.allergies).length).toBe(1);
            }
          }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
