/**
 * Visit actions. Visits are never removed. Corrections never include the fact
 * fields (`errorBy`, `errorReason`, `referralId`), and a visit entered in
 * error can no longer be changed. Notes are collaborative text: only the part
 * the person changed is sent to core, so edits from other phones survive.
 */
import { fail, ok, type Result } from "../../lib/result";
import { today as localToday } from "../../lib/today";
import {
  isValidDate,
  MISSING_RECORD,
  optionalDate,
  requireText,
  requireWorker,
} from "../../lib/validate";
import type { Team } from "../../space/open-team";
import { rebaseChange, type TextChange } from "./text-edit";
import { EMPTY_VITALS, validateVitals, type Vitals } from "./vitals";

export type Place = "home" | "facility";
export type VisitReason =
  | "antenatal"
  | "child-health"
  | "fever-malaria"
  | "chronic"
  | "injury"
  | "other";

const PLACES: readonly Place[] = ["home", "facility"];
const REASONS: readonly VisitReason[] = [
  "antenatal",
  "child-health",
  "fever-malaria",
  "chronic",
  "injury",
  "other",
];

export interface NewVisit extends Partial<Vitals> {
  patientId: string;
  place: Place;
  /** `YYYY-MM-DD`. Defaults to `today()`, the phone's local date. */
  visitDate?: string;
  reason?: VisitReason;
  complaint?: string;
  findings?: string;
  diagnosis?: string;
  treatment?: string;
  followUpOn?: string | null;
  notes?: string;
  worker: string;
}

export interface VisitEdit extends Partial<Vitals> {
  place?: Place;
  visitDate?: string;
  reason?: VisitReason;
  complaint?: string;
  findings?: string;
  diagnosis?: string;
  treatment?: string;
  followUpOn?: string | null;
  /** The notes the person wants. */
  notes?: string;
}

const IN_ERROR = "This visit was entered in error and cannot be changed.";
export const NOTES_CLASH =
  "Another device changed these notes at the same spot. Your text is still here. " +
  "Copy it, close this visit, and edit the notes again.";

function checkDate(date: string): Result<string> {
  return isValidDate(date)
    ? ok(date)
    : fail("The visit date is not a valid date. Use year-month-day, for example 2026-06-15.");
}

function checkPlace(place: Place): Result<Place> {
  return PLACES.includes(place) ? ok(place) : fail("Choose home or facility.");
}

function checkReason(reason: VisitReason): Result<VisitReason> {
  return REASONS.includes(reason) ? ok(reason) : fail("Choose a reason for the visit.");
}

const VITAL_KEYS: (keyof Vitals)[] = [
  "temperatureTenthsC",
  "systolic",
  "diastolic",
  "pulse",
  "weightTenthsKg",
];

/** Records a visit and returns its ID. Writes nothing when the input is not valid. */
export function recordVisit(team: Team, input: NewVisit): Result<string> {
  const patient = requireText(input.patientId, "Choose the patient.");
  if (!patient.ok) return patient;
  const place = checkPlace(input.place);
  if (!place.ok) return place;
  const date = checkDate(input.visitDate ?? localToday());
  if (!date.ok) return date;
  const reason = checkReason(input.reason ?? "other");
  if (!reason.ok) return reason;
  const worker = requireWorker(input.worker);
  if (!worker.ok) return worker;
  const vitals: Vitals = { ...EMPTY_VITALS };
  for (const key of VITAL_KEYS) vitals[key] = input[key] ?? null;
  const checked = validateVitals(vitals);
  if (!checked.ok) return checked;
  const followUp = optionalDate(input.followUpOn, "The follow-up date");
  if (!followUp.ok) return followUp;
  if (team.collection("patients").get(input.patientId) === undefined) return fail(MISSING_RECORD);

  const visits = team.collection("visits");
  const id = visits.create({
    patientId: input.patientId,
    place: place.value,
    visitDate: date.value,
    reason: reason.value,
    complaint: (input.complaint ?? "").trim(),
    findings: (input.findings ?? "").trim(),
    diagnosis: (input.diagnosis ?? "").trim(),
    treatment: (input.treatment ?? "").trim(),
    ...checked.value,
    followUpOn: followUp.value,
    referralId: null,
    recordedBy: worker.value,
    errorBy: null,
    errorReason: null,
  });
  const notes = input.notes ?? "";
  if (notes !== "") visits.editText(id, "notes", { index: 0, insert: notes });
  return ok(id);
}

/**
 * Corrects a visit. `notesBase` is the notes text the person's edit box
 * started from; only the change from it to `patch.notes` is applied on top of
 * the current notes. If another phone changed the same words, the whole edit
 * is refused and nothing is written.
 */
export function editVisit(team: Team, id: string, patch: VisitEdit, notesBase?: string): Result<void> {
  const visits = team.collection("visits");
  const visit = visits.get(id);
  if (visit === undefined) return fail(MISSING_RECORD);
  if (visit.errorBy !== null) return fail(IN_ERROR);

  const update: {
    place?: Place;
    visitDate?: string;
    reason?: VisitReason;
    complaint?: string;
    findings?: string;
    diagnosis?: string;
    treatment?: string;
    followUpOn?: string | null;
  } & Partial<Vitals> = {};

  if (patch.place !== undefined) {
    const place = checkPlace(patch.place);
    if (!place.ok) return place;
    update.place = place.value;
  }
  if (patch.visitDate !== undefined) {
    const date = checkDate(patch.visitDate);
    if (!date.ok) return date;
    update.visitDate = date.value;
  }
  if (patch.reason !== undefined) {
    const reason = checkReason(patch.reason);
    if (!reason.ok) return reason;
    update.reason = reason.value;
  }
  for (const key of ["complaint", "findings", "diagnosis", "treatment"] as const) {
    const v = patch[key];
    if (v !== undefined) update[key] = v.trim();
  }
  const touchesVitals = VITAL_KEYS.some((k) => patch[k] !== undefined);
  if (touchesVitals) {
    const merged: Vitals = { ...EMPTY_VITALS };
    for (const key of VITAL_KEYS) merged[key] = patch[key] !== undefined ? (patch[key] ?? null) : visit[key];
    const checked = validateVitals(merged);
    if (!checked.ok) return checked;
    for (const key of VITAL_KEYS) if (patch[key] !== undefined) update[key] = merged[key];
  }
  if (patch.followUpOn !== undefined) {
    const followUp = optionalDate(patch.followUpOn, "The follow-up date");
    if (!followUp.ok) return followUp;
    update.followUpOn = followUp.value;
  }

  // Work out the notes change before writing anything, so a clash leaves the visit untouched.
  let notesChange: TextChange | null = null;
  if (patch.notes !== undefined) {
    const rebased = rebaseChange(notesBase ?? visit.notes, patch.notes, visit.notes);
    if (!rebased.ok) return fail(NOTES_CLASH);
    notesChange = rebased.change;
  }

  if (Object.keys(update).length > 0) visits.update(id, update);
  if (notesChange !== null) visits.editText(id, "notes", notesChange);
  return ok(undefined);
}

/** Marks a visit as entered in error, with a reason. Writes only the two fact fields. */
export function markVisitInError(team: Team, id: string, reason: string, worker: string): Result<void> {
  const visits = team.collection("visits");
  const visit = visits.get(id);
  if (visit === undefined) return fail(MISSING_RECORD);
  const why = requireText(reason, "Say why this visit was entered in error.");
  if (!why.ok) return why;
  const by = requireWorker(worker);
  if (!by.ok) return by;
  if (visit.errorBy !== null) return fail("This visit is already marked as entered in error.");
  visits.update(id, { errorBy: by.value, errorReason: why.value });
  return ok(undefined);
}
