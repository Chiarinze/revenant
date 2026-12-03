/**
 * Allergy actions. Allergies are never removed. "Entered in error" is a fact
 * that is written once, from `null` to a value, so it cannot move backwards.
 */
import { fail, ok, type Result } from "../../lib/result";
import { today as localToday } from "../../lib/today";
import { MISSING_RECORD, requireText, requireWorker } from "../../lib/validate";
import type { Team } from "../../space/open-team";

export type Severity = "mild" | "moderate" | "severe" | "unknown";
const SEVERITIES: readonly Severity[] = ["mild", "moderate", "severe", "unknown"];

export interface NewAllergy {
  substance: string;
  reaction?: string | null;
  /** Defaults to `unknown`. */
  severity?: Severity;
  worker: string;
  today?: string;
}

export interface AllergyEdit {
  substance?: string;
  reaction?: string | null;
  severity?: Severity;
}

const NO_SUBSTANCE = "Enter what the patient is allergic to.";
const IN_ERROR = "This allergy was entered in error and cannot be changed.";

function cleanReaction(reaction: string | null | undefined): string | null {
  if (reaction === null || reaction === undefined) return null;
  const trimmed = reaction.trim();
  return trimmed === "" ? null : trimmed;
}

/** Adds an allergy to a patient and returns its ID. Every allergy is its own record, so none is ever lost in a merge. */
export function addAllergy(team: Team, patientId: string, input: NewAllergy): Result<string> {
  const substance = requireText(input.substance, NO_SUBSTANCE);
  if (!substance.ok) return substance;
  const worker = requireWorker(input.worker);
  if (!worker.ok) return worker;
  const severity = input.severity ?? "unknown";
  if (!SEVERITIES.includes(severity)) return fail("Choose mild, moderate, severe or unknown.");
  if (team.collection("patients").get(patientId) === undefined) return fail(MISSING_RECORD);
  const id = team.collection("allergies").create({
    patientId,
    substance: substance.value,
    reaction: cleanReaction(input.reaction),
    severity,
    recordedBy: worker.value,
    recordedOn: input.today ?? localToday(),
    errorBy: null,
    errorReason: null,
  });
  return ok(id);
}

/** Corrects the substance, reaction or severity. Never touches the entered-in-error facts. */
export function editAllergy(team: Team, id: string, patch: AllergyEdit): Result<void> {
  const allergies = team.collection("allergies");
  const allergy = allergies.get(id);
  if (allergy === undefined) return fail(MISSING_RECORD);
  if (allergy.errorBy !== null) return fail(IN_ERROR);
  const update: { substance?: string; reaction?: string | null; severity?: Severity } = {};
  if (patch.substance !== undefined) {
    const substance = requireText(patch.substance, NO_SUBSTANCE);
    if (!substance.ok) return substance;
    update.substance = substance.value;
  }
  if (patch.reaction !== undefined) update.reaction = cleanReaction(patch.reaction);
  if (patch.severity !== undefined) {
    if (!SEVERITIES.includes(patch.severity)) return fail("Choose mild, moderate, severe or unknown.");
    update.severity = patch.severity;
  }
  if (Object.keys(update).length > 0) allergies.update(id, update);
  return ok(undefined);
}

/** Marks an allergy as entered in error, with a reason. Writes only the two fact fields. */
export function markAllergyInError(team: Team, id: string, reason: string, worker: string): Result<void> {
  const allergies = team.collection("allergies");
  const allergy = allergies.get(id);
  if (allergy === undefined) return fail(MISSING_RECORD);
  const why = requireText(reason, "Say why this allergy was entered in error.");
  if (!why.ok) return why;
  const by = requireWorker(worker);
  if (!by.ok) return by;
  if (allergy.errorBy !== null) return fail("This allergy is already marked as entered in error.");
  allergies.update(id, { errorBy: by.value, errorReason: why.value });
  return ok(undefined);
}

/** The patient's allergies that are not entered in error, oldest first, then by ID. */
export function activeAllergies<
  T extends { id: string; patientId: string; recordedOn: string; errorBy: string | null },
>(allergies: readonly T[], patientId: string): T[] {
  return allergies
    .filter((a) => a.patientId === patientId && a.errorBy === null)
    .sort((a, b) =>
      a.recordedOn !== b.recordedOn
        ? a.recordedOn < b.recordedOn
          ? -1
          : 1
        : a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : 0,
    );
}
