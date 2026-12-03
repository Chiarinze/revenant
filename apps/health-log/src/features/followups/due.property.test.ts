import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { daysBetween, followUpsDue, type FollowUpVisit } from "./due";

// Property 5: Follow-ups due match the rule.
const TODAY = "2026-06-15";
const dates = ["2026-05-30", "2026-06-01", "2026-06-10", "2026-06-14", "2026-06-15", "2026-06-16", "2026-07-01"];
const date = fc.constantFrom(...dates);

const visitArb = (patientIds: string[]) =>
  fc.record({
    id: fc.uuid(),
    patientId: fc.constantFrom(...patientIds),
    visitDate: date,
    followUpOn: fc.option(date, { nil: null }),
    errorBy: fc.option(fc.constant("Ada"), { nil: null }),
  });

/** A straightforward version of the rule, written differently from the real one. */
function reference(patientIds: string[], visits: FollowUpVisit[], today: string) {
  const out: { patientId: string; followUpOn: string; daysOverdue: number }[] = [];
  for (const patientId of patientIds) {
    const mine = visits
      .filter((v) => v.patientId === patientId && v.errorBy === null)
      .sort((a, b) => (a.visitDate === b.visitDate ? (a.id < b.id ? 1 : -1) : a.visitDate < b.visitDate ? 1 : -1));
    const latest = mine[0];
    if (latest !== undefined && latest.followUpOn !== null && latest.followUpOn <= today) {
      const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${latest.followUpOn}T00:00:00Z`);
      out.push({ patientId, followUpOn: latest.followUpOn, daysOverdue: ms / 86_400_000 });
    }
  }
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue || (a.patientId < b.patientId ? -1 : 1));
}

describe("Property 5: follow-ups due match the rule", () => {
  const patientIds = ["p1", "p2", "p3"];

  it("equals the reference implementation", () => {
    fc.assert(
      fc.property(fc.array(visitArb(patientIds), { maxLength: 15 }), (visits) => {
        const patients = patientIds.map((id) => ({ id }));
        expect(followUpsDue(patients, visits, TODAY)).toEqual(reference(patientIds, visits, TODAY));
      }),
      { numRuns: 500 },
    );
  });

  it("does not depend on the order of the visits", () => {
    fc.assert(
      fc.property(fc.array(visitArb(patientIds), { maxLength: 15 }), (visits) => {
        const patients = patientIds.map((id) => ({ id }));
        expect(followUpsDue(patients, [...visits].reverse(), TODAY)).toEqual(followUpsDue(patients, visits, TODAY));
      }),
    );
  });

  it("removes a patient when a newer visit without a follow-up date is recorded", () => {
    fc.assert(
      fc.property(fc.array(visitArb(patientIds), { maxLength: 15 }), (visits) => {
        const patients = patientIds.map((id) => ({ id }));
        const newer: FollowUpVisit = {
          id: "zzzz-newest",
          patientId: "p1",
          visitDate: "2026-07-02",
          followUpOn: null,
          errorBy: null,
        };
        const due = followUpsDue(patients, [...visits, newer], TODAY);
        expect(due.some((d) => d.patientId === "p1")).toBe(false);
      }),
    );
  });

  it("daysBetween agrees with date arithmetic on UTC dates", () => {
    fc.assert(
      fc.property(date, date, (a, b) => {
        expect(daysBetween(a, b)).toBe((Date.parse(b) - Date.parse(a)) / 86_400_000);
      }),
    );
  });
});
