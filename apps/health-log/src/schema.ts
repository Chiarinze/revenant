import { collection, defineSchema, text, value } from "@revenant/core";

/**
 * The health log's data. This is the only place merge rules are declared.
 *
 * - Patients, allergies, visits and referrals get random IDs, so two phones
 *   registering "Musa Ibrahim" never merge two people into one.
 * - Optional values are stored as `null`, never left out.
 * - "Fact" fields (`errorBy`, `errorReason`, `acknowledgedBy`, `cancelledBy`,
 *   `cancelReason`, `referralId`) are only ever written from `null` to a value.
 * - Dates are `YYYY-MM-DD` text, used for display and sorting only.
 * - Nothing is stored that can be calculated: referral status, follow-ups due
 *   and duplicate flags are derived.
 */
export const schema = defineSchema({
  team: collection(
    {
      name: value<string>(),
    },
    { key: () => "team" },
  ),
  patients: collection({
    fullName: value<string>(),
    sex: value<"female" | "male" | "unrecorded">(),
    birthDate: value<string | null>(),
    birthYear: value<number | null>(),
    ageEstimated: value<boolean>(),
    village: value<string>(),
    phone: value<string | null>(),
    registeredBy: value<string>(),
    registeredOn: value<string>(),
  }),
  allergies: collection({
    patientId: value<string>(),
    substance: value<string>(),
    reaction: value<string | null>(),
    severity: value<"mild" | "moderate" | "severe" | "unknown">(),
    recordedBy: value<string>(),
    recordedOn: value<string>(),
    errorBy: value<string | null>(),
    errorReason: value<string | null>(),
  }),
  visits: collection({
    patientId: value<string>(),
    place: value<"home" | "facility">(),
    visitDate: value<string>(),
    reason: value<"antenatal" | "child-health" | "fever-malaria" | "chronic" | "injury" | "other">(),
    complaint: value<string>(),
    findings: value<string>(),
    diagnosis: value<string>(),
    treatment: value<string>(),
    temperatureTenthsC: value<number | null>(),
    systolic: value<number | null>(),
    diastolic: value<number | null>(),
    pulse: value<number | null>(),
    weightTenthsKg: value<number | null>(),
    followUpOn: value<string | null>(),
    referralId: value<string | null>(),
    recordedBy: value<string>(),
    errorBy: value<string | null>(),
    errorReason: value<string | null>(),
    notes: text(),
  }),
  referrals: collection({
    patientId: value<string>(),
    fromVisitId: value<string | null>(),
    reason: value<string>(),
    urgency: value<"routine" | "urgent">(),
    referredBy: value<string>(),
    referredOn: value<string>(),
    acknowledgedBy: value<string | null>(),
    cancelledBy: value<string | null>(),
    cancelReason: value<string | null>(),
  }),
});

export type HealthSchema = typeof schema;
