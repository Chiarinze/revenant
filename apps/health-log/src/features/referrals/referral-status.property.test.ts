/**
 * Property 2: Referral status never moves backwards and does not depend on sync order.
 *
 * Validates: Requirements 7.5, 7.6
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { acknowledgeReferral, cancelReferral, createReferral, linkArrival } from "./actions";
import { referralStatus, statusRank } from "./status";
import { registerPatient } from "../patients/actions";
import { recordVisit } from "../visits/actions";
import { syncAll, syncWithReordering, withPhones, type Phone } from "../../test-support/phones";

const actionArb = fc.record({
  phone: fc.nat(2),
  kind: fc.constantFrom("acknowledge", "cancel", "arrive" as const),
});
const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

function statusOn(phone: Phone, referralId: string) {
  const snap = phone.space.getSnapshot();
  const referral = snap.referrals.find((r) => r.id === referralId);
  if (referral === undefined) throw new Error("referral missing");
  return referralStatus(referral, snap.visits);
}

describe("Property 2: referral status never moves backwards", () => {
  it("all phones agree after sync, at a rank no lower than any phone showed before", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(actionArb, { minLength: 1, maxLength: 8 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        (count, actions, deliveries) =>
          withPhones(count, (room, phones) => {
            const first = phones[0]!;
            const patient = registerPatient(first.space, { fullName: "Ada", village: "V", worker: "Ada" });
            if (!patient.ok) throw new Error(patient.error);
            const referral = createReferral(first.space, {
              patientId: patient.value,
              reason: "Fever",
              urgency: "urgent",
              worker: "Ada",
            });
            if (!referral.ok) throw new Error(referral.error);
            syncAll(room, phones);
            for (const p of phones) p.transport.disconnect();

            // Offline: each phone acts on what it sees. Refused actions are fine.
            for (const action of actions) {
              const phone = phones[action.phone % count]!;
              const worker = `worker-${action.phone % count}`;
              if (action.kind === "acknowledge") acknowledgeReferral(phone.space, referral.value, worker);
              else if (action.kind === "cancel") cancelReferral(phone.space, referral.value, "No longer needed", worker);
              else {
                const visit = recordVisit(phone.space, { patientId: patient.value, place: "facility", worker });
                if (!visit.ok) throw new Error(visit.error);
                linkArrival(phone.space, visit.value, referral.value);
              }
            }
            const before = Math.max(...phones.map((p) => statusRank(statusOn(p, referral.value))));

            syncWithReordering(room, phones, deliveries);

            const after = phones.map((p) => statusOn(p, referral.value));
            expect(new Set(after).size).toBe(1);
            expect(statusRank(after[0]!)).toBeGreaterThanOrEqual(before);
          }),
      ),
      { numRuns: 100 },
    );
  }, 180_000);
});
