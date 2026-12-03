export interface AgeFields {
  birthDate: string | null;
  birthYear: number | null;
  ageEstimated: boolean;
}

/** The birth year to store for an estimated age. `today` is `YYYY-MM-DD`, from `lib/today.ts`. */
export function estimatedBirthYear(ageYears: number, today: string): number {
  return Number(today.slice(0, 4)) - ageYears;
}

/** Age text for a list row: "34 years", "about 34 years", "under 1 year" or "age not recorded". */
export function formatAge(patient: AgeFields, today: string): string {
  const years = ageInYears(patient, today);
  if (years === null) return "age not recorded";
  if (years < 1) return "under 1 year";
  const unit = years === 1 ? "year" : "years";
  return patient.ageEstimated ? `about ${years} ${unit}` : `${years} ${unit}`;
}

function ageInYears(patient: AgeFields, today: string): number | null {
  const ty = Number(today.slice(0, 4));
  if (patient.birthDate !== null) {
    const by = Number(patient.birthDate.slice(0, 4));
    const birthdayThisYear = patient.birthDate.slice(5) <= today.slice(5);
    return Math.max(0, ty - by - (birthdayThisYear ? 0 : 1));
  }
  if (patient.birthYear !== null) return Math.max(0, ty - patient.birthYear);
  return null;
}
