/**
 * Referral actions. Progress is recorded as facts (`acknowledgedBy`,
 * `cancelledBy` and `cancelReason` on the referral, `referralId` on the
 * arrival visit), each written once from `null` to a value. The status shown
 * is derived from them by `referralStatus`, so it never moves backwards.
 */
import { fail, ok, type Result } from "../../lib/result";
import { today as localToday } from "../../lib/today";
import { MISSING_RECORD, requireText, requireWorker } from "../../lib/validate";
import type { Team } from "../../space/open-team";
import { referralStatus } from "./status";

export type Urgency = "routine" | "urgent";

export interface NewReferral {
  patientId: string;
  /** The visit the referral was made from, if any. */
  fromVisitId?: string | null;
  reason: string;
  urgency: Urgency;
  worker: string;
  today?: string;
}

function statusOf(team: Team, referral: Parameters<typeof referralStatus>[0]) {
  return referralStatus(referral, team.collection("visits").all());
}

/** Creates a referral and returns its ID. */
export function createReferral(team: Team, input: NewReferral): Result<string> {
  const reason = requireText(input.reason, "Say why the patient is being referred.");
  if (!reason.ok) return reason;
  if (input.urgency !== "routine" && input.urgency !== "urgent") return fail("Choose routine or urgent.");
  const worker = requireWorker(input.worker);
  if (!worker.ok) return worker;
  if (team.collection("patients").get(input.patientId) === undefined) return fail(MISSING_RECORD);
  const fromVisitId = input.fromVisitId ?? null;
  if (fromVisitId !== null) {
    const visit = team.collection("visits").get(fromVisitId);
    if (visit === undefined) return fail(MISSING_RECORD);
    if (visit.patientId !== input.patientId) return fail("That visit is for a different patient.");
  }
  const id = team.collection("referrals").create({
    patientId: input.patientId,
    fromVisitId,
    reason: reason.value,
    urgency: input.urgency,
    referredBy: worker.value,
    referredOn: input.today ?? localToday(),
    acknowledgedBy: null,
    cancelledBy: null,
    cancelReason: null,
  });
  return ok(id);
}

/** Records who at the facility acknowledged an open referral. */
export function acknowledgeReferral(team: Team, id: string, worker: string): Result<void> {
  const referrals = team.collection("referrals");
  const referral = referrals.get(id);
  if (referral === undefined) return fail(MISSING_RECORD);
  const by = requireWorker(worker);
  if (!by.ok) return by;
  const status = statusOf(team, referral);
  if (status === "acknowledged") return fail("This referral is already acknowledged.");
  if (status === "cancelled") return fail("This referral was cancelled.");
  if (status === "arrived") return fail("The patient has already arrived for this referral.");
  if (referral.acknowledgedBy !== null) return fail("This referral is already acknowledged.");
  referrals.update(id, { acknowledgedBy: by.value });
  return ok(undefined);
}

/**
 * Cancels a referral that is still waiting (open or acknowledged), with a
 * reason. A cancelled referral that later gets an arrival shows as arrived.
 */
export function cancelReferral(team: Team, id: string, reason: string, worker: string): Result<void> {
  const referrals = team.collection("referrals");
  const referral = referrals.get(id);
  if (referral === undefined) return fail(MISSING_RECORD);
  const why = requireText(reason, "Say why the referral is cancelled.");
  if (!why.ok) return why;
  const by = requireWorker(worker);
  if (!by.ok) return by;
  const status = statusOf(team, referral);
  if (status === "cancelled" || referral.cancelledBy !== null) return fail("This referral is already cancelled.");
  if (status === "arrived") return fail("The patient has already arrived for this referral.");
  referrals.update(id, { cancelledBy: by.value, cancelReason: why.value });
  return ok(undefined);
}

/** Marks a facility visit as the arrival for a referral of the same patient. */
export function linkArrival(team: Team, visitId: string, referralId: string): Result<void> {
  const visits = team.collection("visits");
  const visit = visits.get(visitId);
  const referral = team.collection("referrals").get(referralId);
  if (visit === undefined || referral === undefined) return fail(MISSING_RECORD);
  if (visit.errorBy !== null) return fail("This visit was entered in error and cannot be linked.");
  if (visit.place !== "facility") return fail("Only a visit at the facility can be the arrival for a referral.");
  if (visit.patientId !== referral.patientId) return fail("This visit is for a different patient than the referral.");
  if (visit.referralId !== null) return fail("This visit is already linked to a referral.");
  if (statusOf(team, referral) === "arrived") return fail("The patient has already arrived for this referral.");
  visits.update(visitId, { referralId });
  return ok(undefined);
}
