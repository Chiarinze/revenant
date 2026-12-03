import { describe, it, expect } from "vitest";
import { loadDemoData } from "./demo-data";
import { followUpsDue } from "../followups/due";
import { referralStatus } from "../referrals/status";
import { activeAllergies } from "../allergies/actions";
import { abnormalVitals } from "../visits/vitals";
import { addDays } from "../../lib/today";
import { withTeam } from "../../test-support/with-team";

describe("loadDemoData", () => {
  it("creates the expected fictional records through the normal actions", async () => {
    await withTeam((team) => {
      const result = loadDemoData(team, "Ada", "2026-06-15");
      expect(result.ok).toBe(true);
      const snap = team.getSnapshot();
      expect(snap.patients.map((p) => p.fullName).sort()).toEqual([
        "Demo: Amina Bello",
        "Demo: Chidi Okafor",
        "Demo: Musa Ibrahim",
      ]);
      expect(snap.patients.every((p) => p.village.startsWith("Demo Village"))).toBe(true);
      const amina = snap.patients.find((p) => p.fullName === "Demo: Amina Bello");
      expect(activeAllergies(snap.allergies, amina?.id ?? "")).toHaveLength(2);
      expect(snap.visits.some((v) => v.place === "home")).toBe(true);
      expect(snap.visits.some((v) => v.place === "facility")).toBe(true);
      expect(snap.visits.some((v) => abnormalVitals(v).has("temperatureTenthsC"))).toBe(true);
      const statuses = snap.referrals.map((r) => `${r.urgency}:${referralStatus(r, snap.visits)}`).sort();
      expect(statuses).toEqual(["routine:arrived", "urgent:open"]);
      expect(snap.visits.every((v) => v.recordedBy === "Ada")).toBe(true);
    });
  });

  it("makes the follow-up overdue for several different 'today' values", async () => {
    for (const day of ["2026-01-01", "2026-03-01", "2028-02-29", "2026-12-31", "2027-07-04"]) {
      await withTeam((team) => {
        expect(loadDemoData(team, "Ada", day).ok).toBe(true);
        const { patients, visits } = team.getSnapshot();
        const due = followUpsDue(patients, visits, day);
        expect(due).toHaveLength(1);
        expect(due[0]?.daysOverdue).toBe(3);
        expect(due[0]?.followUpOn).toBe(addDays(day, -3));
      });
    }
  });
});
