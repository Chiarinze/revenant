/**
 * Patient actions. Each one checks the input, then calls core. A patient
 * always gets a random ID, so registering never merges two people on name.
 */
import { fail, ok, type Result } from "../../lib/result";
import { today as localToday } from "../../lib/today";
import {
  MISSING_RECORD,
  optionalDate,
  requireText,
  requireWorker,
} from "../../lib/validate";
import type { Team } from "../../space/open-team";
import { estimatedBirthYear } from "./age";

export type Sex = "female" | "male" | "unrecorded";

export interface NewPatient {
  fullName: string;
  village: string;
  sex?: Sex;
  /** `YYYY-MM-DD`. Wins over `ageYears` when both are given. */
  birthDate?: string | null;
  /** Estimated age in whole years. Stored as a birth year, marked as estimated. */
  ageYears?: number | null;
  phone?: string | null;
  /** This phone's worker name. */
  worker: string;
  /** Today's local date. Defaults to `today()`. */
  today?: string;
}

export interface PatientEdit {
  fullName?: string;
  village?: string;
  sex?: Sex;
  birthDate?: string | null;
  ageYears?: number | null;
  phone?: string | null;
  today?: string;
}

const MAX_AGE = 120;

const NO_NAME = "Enter the patient's full name.";
const NO_VILLAGE = "Enter the village or address.";

interface AgeFields {
  birthDate: string | null;
  birthYear: number | null;
  ageEstimated: boolean;
}

function resolveAge(
  birthDate: string | null | undefined,
  ageYears: number | null | undefined,
  today: string,
): Result<AgeFields | undefined> {
  const date = optionalDate(birthDate, "The date of birth");
  if (!date.ok) return date;
  if (date.value !== null) {
    if (date.value > today) return fail("The date of birth cannot be in the future.");
    return ok({ birthDate: date.value, birthYear: null, ageEstimated: false });
  }
  if (ageYears !== null && ageYears !== undefined) {
    if (!Number.isInteger(ageYears) || ageYears < 0 || ageYears > MAX_AGE) {
      return fail(`The age must be a whole number from 0 to ${MAX_AGE}.`);
    }
    return ok({
      birthDate: null,
      birthYear: estimatedBirthYear(ageYears, today),
      ageEstimated: true,
    });
  }
  // Nothing given: for a new patient this means "not recorded".
  return ok(undefined);
}

function cleanPhone(phone: string | null | undefined): string | null {
  if (phone === null || phone === undefined) return null;
  const trimmed = phone.trim();
  return trimmed === "" ? null : trimmed;
}

/** Registers a patient and returns the new ID. Writes nothing when the input is not valid. */
export function registerPatient(team: Team, input: NewPatient): Result<string> {
  const name = requireText(input.fullName, NO_NAME);
  if (!name.ok) return name;
  const village = requireText(input.village, NO_VILLAGE);
  if (!village.ok) return village;
  const worker = requireWorker(input.worker);
  if (!worker.ok) return worker;
  const today = input.today ?? localToday();
  const age = resolveAge(input.birthDate, input.ageYears, today);
  if (!age.ok) return age;
  const id = team.collection("patients").create({
    fullName: name.value,
    sex: input.sex ?? "unrecorded",
    birthDate: age.value?.birthDate ?? null,
    birthYear: age.value?.birthYear ?? null,
    ageEstimated: age.value?.ageEstimated ?? false,
    village: village.value,
    phone: cleanPhone(input.phone),
    registeredBy: worker.value,
    registeredOn: today,
  });
  return ok(id);
}

/** Corrects a patient's details. Who registered them, and when, never change. */
export function editPatient(team: Team, id: string, patch: PatientEdit): Result<void> {
  const patients = team.collection("patients");
  if (patients.get(id) === undefined) return fail(MISSING_RECORD);
  const update: {
    fullName?: string;
    village?: string;
    sex?: Sex;
    birthDate?: string | null;
    birthYear?: number | null;
    ageEstimated?: boolean;
    phone?: string | null;
  } = {};
  if (patch.fullName !== undefined) {
    const name = requireText(patch.fullName, NO_NAME);
    if (!name.ok) return name;
    update.fullName = name.value;
  }
  if (patch.village !== undefined) {
    const village = requireText(patch.village, NO_VILLAGE);
    if (!village.ok) return village;
    update.village = village.value;
  }
  if (patch.sex !== undefined) update.sex = patch.sex;
  if (patch.birthDate !== undefined || patch.ageYears !== undefined) {
    const age = resolveAge(patch.birthDate, patch.ageYears, patch.today ?? localToday());
    if (!age.ok) return age;
    if (age.value !== undefined) {
      update.birthDate = age.value.birthDate;
      update.birthYear = age.value.birthYear;
      update.ageEstimated = age.value.ageEstimated;
    } else {
      // Both cleared: age is not recorded.
      update.birthDate = null;
      update.birthYear = null;
      update.ageEstimated = false;
    }
  }
  if (patch.phone !== undefined) update.phone = cleanPhone(patch.phone);
  if (Object.keys(update).length > 0) patients.update(id, update);
  return ok(undefined);
}
