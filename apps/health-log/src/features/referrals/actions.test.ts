import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { acknowledgeReferral, cancelReferral, createReferral, linkArrival } from "./actions";
import { referralStatus } from "./status";
import { registerPatient } from "../patients/actions";
import { markVisitInError, recordVisit } from "../visits/actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";

let closeRoom: () => Promise<void>;
let phone: Phone;
let patientId: string;
let otherPatientId: string;

beforeEach(async () => {
  resetIndexedDb();
  const made = await createRoom();
  closeRoom = made.close;
  phone = await openPhone(made.room);
  const p = registerPatient(phone.space, { fullName: "Ada", village: "V", worker: "Ada" });
  const q = registerPatient(phone.space, { fullName: "Bola", village: "V", worker: "Ada" });
  if (!p.ok || !q.ok) throw new Error("setup");
  patientId = p.value;
  otherPatientId = q.value;
});
afterEach(async () => {
  await phone.space.close();
  await closeRoom();
});

const referrals = () => phone.space.collection("referrals");
const status = (id: string) => referralStatus(referrals().get(id)!, phone.space.collection("visits").all());

function refer(extra: Record<string, unknown> = {}) {
  const r = createReferral(phone.space, { patientId, reason: "High fever", urgency: "urgent", worker: "Ada", today: "2026-06-10", ...extra });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function visit(place: "home" | "facility", pid = patientId) {
  const r = recordVisit(phone.space, { patientId: pid, place, visitDate: "2026-06-11", worker: "Bola" });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("createReferral", () => {
  it("creates an open referral with every fact empty", () => {
    const from = visit("home");
    const id = refer({ fromVisitId: from });
    expect(referrals().get(id)).toMatchObject({
      patientId,
      fromVisitId: from,
      reason: "High fever",
      urgency: "urgent",
      referredBy: "Ada",
      referredOn: "2026-06-10",
      acknowledgedBy: null,
      cancelledBy: null,
      cancelReason: null,
    });
    expect(status(id)).toBe("open");
  });
  it.each([
    [{ reason: " " }, "Say why the patient is being referred."],
    [{ urgency: "soon" }, "Choose routine or urgent."],
    [{ worker: "" }, "Enter your name first"],
    [{ patientId: "missing" }, "This record no longer exists."],
    [{ fromVisitId: "missing" }, "This record no longer exists."],
  ])("refuses %j and writes nothing", (patch, message) => {
    const r = createReferral(phone.space, { patientId, reason: "x", urgency: "routine", worker: "Ada", ...(patch as object) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(message);
    expect(referrals().all()).toHaveLength(0);
  });
  it("refuses a from-visit of another patient", () => {
    const from = visit("home", otherPatientId);
    const r = createReferral(phone.space, { patientId, fromVisitId: from, reason: "x", urgency: "routine", worker: "Ada" });
    expect(r).toEqual({ ok: false, error: "That visit is for a different patient." });
  });
});

describe("acknowledgeReferral", () => {
  it("records who acknowledged it", () => {
    const id = refer();
    expect(acknowledgeReferral(phone.space, id, "Nurse Chidi").ok).toBe(true);
    expect(referrals().get(id)?.acknowledgedBy).toBe("Nurse Chidi");
    expect(status(id)).toBe("acknowledged");
  });
  it("refuses a second acknowledgement and keeps the first", () => {
    const id = refer();
    acknowledgeReferral(phone.space, id, "Chidi");
    expect(acknowledgeReferral(phone.space, id, "Dayo")).toEqual({ ok: false, error: "This referral is already acknowledged." });
    expect(referrals().get(id)?.acknowledgedBy).toBe("Chidi");
  });
  it("refuses a cancelled or arrived referral, a missing one, and a blank worker", () => {
    const cancelled = refer();
    cancelReferral(phone.space, cancelled, "Better", "Ada");
    expect(acknowledgeReferral(phone.space, cancelled, "Chidi")).toEqual({ ok: false, error: "This referral was cancelled." });
    const arrived = refer();
    linkArrival(phone.space, visit("facility"), arrived);
    expect(acknowledgeReferral(phone.space, arrived, "Chidi")).toEqual({
      ok: false,
      error: "The patient has already arrived for this referral.",
    });
    expect(acknowledgeReferral(phone.space, "missing", "Chidi")).toEqual({ ok: false, error: "This record no longer exists." });
    expect(acknowledgeReferral(phone.space, refer(), " ").ok).toBe(false);
  });
});

describe("cancelReferral", () => {
  it("cancels an open or acknowledged referral with a reason", () => {
    const open = refer();
    expect(cancelReferral(phone.space, open, " Fever gone ", "Ada").ok).toBe(true);
    expect(referrals().get(open)).toMatchObject({ cancelledBy: "Ada", cancelReason: "Fever gone" });
    const acked = refer();
    acknowledgeReferral(phone.space, acked, "Chidi");
    expect(cancelReferral(phone.space, acked, "Moved away", "Ada").ok).toBe(true);
    expect(status(acked)).toBe("cancelled");
  });
  it("needs a reason", () => {
    const id = refer();
    expect(cancelReferral(phone.space, id, "  ", "Ada")).toEqual({ ok: false, error: "Say why the referral is cancelled." });
    expect(referrals().get(id)?.cancelledBy).toBeNull();
  });
  it("refuses a second cancellation and keeps the first reason", () => {
    const id = refer();
    cancelReferral(phone.space, id, "First", "Ada");
    expect(cancelReferral(phone.space, id, "Second", "Bola")).toEqual({ ok: false, error: "This referral is already cancelled." });
    expect(referrals().get(id)?.cancelReason).toBe("First");
  });
  it("refuses an arrived referral and a missing one", () => {
    const id = refer();
    linkArrival(phone.space, visit("facility"), id);
    expect(cancelReferral(phone.space, id, "x", "Ada")).toEqual({
      ok: false,
      error: "The patient has already arrived for this referral.",
    });
    expect(cancelReferral(phone.space, "missing", "x", "Ada").ok).toBe(false);
  });
});

describe("linkArrival", () => {
  it("links a facility visit of the same patient, and the referral shows arrived", () => {
    const id = refer();
    const v = visit("facility");
    expect(linkArrival(phone.space, v, id).ok).toBe(true);
    expect(phone.space.collection("visits").get(v)?.referralId).toBe(id);
    expect(status(id)).toBe("arrived");
  });
  it("lets a cancelled referral arrive", () => {
    const id = refer();
    cancelReferral(phone.space, id, "Felt better", "Ada");
    expect(linkArrival(phone.space, visit("facility"), id).ok).toBe(true);
    expect(status(id)).toBe("arrived");
  });
  it("refuses a home visit", () => {
    expect(linkArrival(phone.space, visit("home"), refer())).toEqual({
      ok: false,
      error: "Only a visit at the facility can be the arrival for a referral.",
    });
  });
  it("refuses a visit for a different patient", () => {
    expect(linkArrival(phone.space, visit("facility", otherPatientId), refer())).toEqual({
      ok: false,
      error: "This visit is for a different patient than the referral.",
    });
  });
  it("refuses a referral that already arrived, and leaves the second visit unlinked", () => {
    const id = refer();
    linkArrival(phone.space, visit("facility"), id);
    const second = visit("facility");
    expect(linkArrival(phone.space, second, id)).toEqual({ ok: false, error: "The patient has already arrived for this referral." });
    expect(phone.space.collection("visits").get(second)?.referralId).toBeNull();
  });
  it("refuses a visit that is already linked, or entered in error", () => {
    const v = visit("facility");
    linkArrival(phone.space, v, refer());
    expect(linkArrival(phone.space, v, refer())).toEqual({ ok: false, error: "This visit is already linked to a referral." });
    const wrong = visit("facility");
    markVisitInError(phone.space, wrong, "Wrong patient", "Bola");
    expect(linkArrival(phone.space, wrong, refer()).ok).toBe(false);
  });
  it("refuses missing records", () => {
    expect(linkArrival(phone.space, "missing", refer())).toEqual({ ok: false, error: "This record no longer exists." });
    expect(linkArrival(phone.space, visit("facility"), "missing")).toEqual({ ok: false, error: "This record no longer exists." });
  });
  it("does not count an arrival visit later marked in error", () => {
    const id = refer();
    const v = visit("facility");
    linkArrival(phone.space, v, id);
    markVisitInError(phone.space, v, "Wrong date", "Bola");
    expect(status(id)).toBe("open");
  });
});
