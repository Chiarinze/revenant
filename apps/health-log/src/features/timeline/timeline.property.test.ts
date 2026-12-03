/**
 * Property 7: Every phone shows the same timeline.
 *
 * Validates: Requirements 8.3
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { groupVisitsByPatient, orderTimeline } from "./order";
import { registerPatient } from "../patients/actions";
import { recordVisit, type Place } from "../visits/actions";
import { syncAll, syncWithReordering, withPhones } from "../../test-support/phones";

const visitArb = fc.record({
  phone: fc.nat(2),
  patient: fc.nat(1),
  // Few dates, so same-date visits are common.
  visitDate: fc.constantFrom("2026-06-01", "2026-06-02", "2026-06-03"),
  place: fc.constantFrom<Place[]>("home", "facility"),
});
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 7: every phone shows the same timeline", () => {
  it("each patient's ordered timeline is identical on every phone", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(visitArb, { minLength: 1, maxLength: 12 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        (count, visits, deliveries) =>
          withPhones(count, (room, phones) => {
            const first = phones[0]!;
            const patientIds = ["Ada", "Bola"].map((name) => {
              const r = registerPatient(first.space, { fullName: name, village: "V", worker: "Ada" });
              if (!r.ok) throw new Error(r.error);
              return r.value;
            });
            syncAll(room, phones);
            for (const p of phones) p.transport.disconnect();

            for (const v of visits) {
              const phone = phones[v.phone % count]!;
              const r = recordVisit(phone.space, {
                patientId: patientIds[v.patient]!,
                place: v.place,
                visitDate: v.visitDate,
                worker: `worker-${v.phone % count}`,
              });
              if (!r.ok) throw new Error(r.error);
            }

            syncWithReordering(room, phones, deliveries);

            const timelines = phones.map((p) => {
              const groups = groupVisitsByPatient(p.space.getSnapshot().visits);
              return patientIds.map((id) => (groups.get(id) ?? []).map((v) => v.id));
            });
            for (const t of timelines) expect(t).toEqual(timelines[0]);
            expect(timelines[0]!.flat()).toHaveLength(visits.length);
            // Ordering the same visits in a different input order changes nothing.
            const all = phones[0]!.space.getSnapshot().visits;
            expect(orderTimeline([...all].reverse()).map((v) => v.id)).toEqual(orderTimeline(all).map((v) => v.id));
          }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
