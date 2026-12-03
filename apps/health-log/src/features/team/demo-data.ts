import { fail, ok, type Result } from "../../lib/result";
import { addDays, today as localToday } from "../../lib/today";
import type { Team } from "../../space/open-team";
import { addAllergy } from "../allergies/actions";
import { registerPatient } from "../patients/actions";
import { createReferral, linkArrival } from "../referrals/actions";
import { recordVisit } from "../visits/actions";

/** Unwraps a result from a normal action. A refusal means the demo data itself is wrong. */
function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

/**
 * Fills an empty team with clearly fictional patients, using the normal
 * actions. Dates are relative to `day` (default: the phone's local date), so
 * the overdue follow-up is always overdue.
 *
 * - "Demo: Amina Bello": two allergies, a home visit 10 days ago with a high
 *   temperature, and a follow-up that was due 3 days ago.
 * - "Demo: Musa Ibrahim": a home visit with high blood pressure and an open
 *   urgent referral.
 * - "Demo: Chidi Okafor": a routine referral that has arrived (a facility
 *   visit is linked to it).
 */
export function loadDemoData(team: Team, worker: string, day: string = localToday()): Result<void> {
  try {
    const amina = must(
      registerPatient(team, {
        fullName: "Demo: Amina Bello",
        village: "Demo Village A",
        sex: "female",
        ageYears: 28,
        worker,
        today: day,
      }),
    );
    const musa = must(
      registerPatient(team, {
        fullName: "Demo: Musa Ibrahim",
        village: "Demo Village B",
        sex: "male",
        ageYears: 54,
        worker,
        today: day,
      }),
    );
    const chidi = must(
      registerPatient(team, {
        fullName: "Demo: Chidi Okafor",
        village: "Demo Village A",
        sex: "male",
        ageYears: 6,
        worker,
        today: day,
      }),
    );

    must(addAllergy(team, amina, { substance: "Penicillin", reaction: "Skin rash", severity: "severe", worker, today: day }));
    must(addAllergy(team, amina, { substance: "Groundnuts", reaction: "Itching", severity: "mild", worker, today: day }));

    must(
      recordVisit(team, {
        patientId: amina,
        place: "home",
        visitDate: addDays(day, -10),
        reason: "fever-malaria",
        complaint: "Fever and headache for two days",
        findings: "Warm to touch, no neck stiffness",
        diagnosis: "Suspected malaria",
        treatment: "Rapid test done, advised fluids and rest",
        temperatureTenthsC: 385,
        systolic: 118,
        diastolic: 76,
        pulse: 96,
        weightTenthsKg: 612,
        followUpOn: addDays(day, -3),
        notes: "Return if the fever lasts past three days.",
        worker,
      }),
    );

    const musaVisit = must(
      recordVisit(team, {
        patientId: musa,
        place: "home",
        visitDate: addDays(day, -8),
        reason: "chronic",
        complaint: "Dizzy in the mornings",
        findings: "Blood pressure high on two readings",
        diagnosis: "High blood pressure",
        systolic: 152,
        diastolic: 96,
        pulse: 84,
        worker,
      }),
    );
    must(
      createReferral(team, {
        patientId: musa,
        fromVisitId: musaVisit,
        reason: "Blood pressure check and medicines at the clinic",
        urgency: "urgent",
        worker,
        today: addDays(day, -8),
      }),
    );

    must(
      recordVisit(team, {
        patientId: chidi,
        place: "home",
        visitDate: addDays(day, -12),
        reason: "child-health",
        complaint: "Missed vaccines",
        weightTenthsKg: 198,
        worker,
      }),
    );
    const chidiReferral = must(
      createReferral(team, {
        patientId: chidi,
        reason: "Catch-up immunisation",
        urgency: "routine",
        worker,
        today: addDays(day, -12),
      }),
    );
    const arrival = must(
      recordVisit(team, {
        patientId: chidi,
        place: "facility",
        visitDate: addDays(day, -5),
        reason: "child-health",
        treatment: "Vaccines given",
        worker,
      }),
    );
    must(linkArrival(team, arrival, chidiReferral));
    return ok(undefined);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Could not load the demo patients.");
  }
}
