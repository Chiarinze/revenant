import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { activeAllergies, addAllergy, editAllergy, markAllergyInError } from "./actions";
import { registerPatient } from "../patients/actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";

let closeRoom: () => Promise<void>;
let phone: Phone;
let patientId: string;

beforeEach(async () => {
  resetIndexedDb();
  const made = await createRoom();
  closeRoom = made.close;
  phone = await openPhone(made.room);
  const p = registerPatient(phone.space, { fullName: "Ada", village: "V", worker: "Ada", today: "2026-06-15" });
  if (!p.ok) throw new Error(p.error);
  patientId = p.value;
});
afterEach(async () => {
  await phone.space.close();
  await closeRoom();
});

const allergies = () => phone.space.collection("allergies");
function add(substance = "Penicillin", extra: { reaction?: string | null; severity?: "mild" | "severe" } = {}) {
  const r = addAllergy(phone.space, patientId, { substance, worker: "Ada", today: "2026-06-15", ...extra });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("addAllergy", () => {
  it("adds with defaults: no reaction, severity unknown", () => {
    const id = add();
    expect(allergies().get(id)).toMatchObject({
      patientId,
      substance: "Penicillin",
      reaction: null,
      severity: "unknown",
      recordedBy: "Ada",
      recordedOn: "2026-06-15",
      errorBy: null,
      errorReason: null,
    });
  });
  it("keeps an optional reaction and severity", () => {
    const id = add("Peanuts", { reaction: " Rash ", severity: "severe" });
    expect(allergies().get(id)).toMatchObject({ reaction: "Rash", severity: "severe" });
  });
  it("refuses a missing substance, worker, patient or severity, and writes nothing", () => {
    expect(addAllergy(phone.space, patientId, { substance: " ", worker: "Ada" })).toEqual({
      ok: false,
      error: "Enter what the patient is allergic to.",
    });
    expect(addAllergy(phone.space, patientId, { substance: "x", worker: "" }).ok).toBe(false);
    expect(addAllergy(phone.space, "missing", { substance: "x", worker: "Ada" })).toEqual({
      ok: false,
      error: "This record no longer exists.",
    });
    expect(addAllergy(phone.space, patientId, { substance: "x", worker: "Ada", severity: "huge" as never }).ok).toBe(false);
    expect(allergies().all()).toHaveLength(0);
  });
});

describe("editAllergy", () => {
  it("corrects substance, reaction and severity", () => {
    const id = add();
    expect(editAllergy(phone.space, id, { substance: "Amoxicillin", reaction: "Hives", severity: "moderate" }).ok).toBe(true);
    expect(allergies().get(id)).toMatchObject({ substance: "Amoxicillin", reaction: "Hives", severity: "moderate", errorBy: null });
  });
  it("refuses an empty substance and changes nothing", () => {
    const id = add();
    expect(editAllergy(phone.space, id, { substance: " ", severity: "severe" }).ok).toBe(false);
    expect(allergies().get(id)).toMatchObject({ substance: "Penicillin", severity: "unknown" });
  });
  it("refuses an allergy entered in error and writes nothing", () => {
    const id = add();
    markAllergyInError(phone.space, id, "Wrong patient", "Bola");
    const before = allergies().get(id);
    const r = editAllergy(phone.space, id, { substance: "Other" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("entered in error");
    expect(allergies().get(id)).toEqual(before);
  });
  it("says so when the allergy no longer exists", () => {
    expect(editAllergy(phone.space, "missing", { substance: "x" }).ok).toBe(false);
  });
});

describe("markAllergyInError", () => {
  it("writes only the two fact fields", () => {
    const id = add("Peanuts", { reaction: "Rash", severity: "mild" });
    const before = allergies().get(id);
    expect(markAllergyInError(phone.space, id, " Typed twice ", "Bola").ok).toBe(true);
    expect(allergies().get(id)).toEqual({ ...before, errorBy: "Bola", errorReason: "Typed twice" });
  });
  it("needs a reason and a worker", () => {
    const id = add();
    expect(markAllergyInError(phone.space, id, "  ", "Bola").ok).toBe(false);
    expect(markAllergyInError(phone.space, id, "why", " ").ok).toBe(false);
    expect(allergies().get(id)?.errorBy).toBeNull();
  });
  it("refuses a second marking and keeps the first", () => {
    const id = add();
    markAllergyInError(phone.space, id, "First", "Bola");
    const r = markAllergyInError(phone.space, id, "Second", "Chidi");
    expect(r.ok).toBe(false);
    expect(allergies().get(id)).toMatchObject({ errorBy: "Bola", errorReason: "First" });
  });
  it("never removes the record", () => {
    const id = add();
    markAllergyInError(phone.space, id, "x", "Bola");
    expect(allergies().all()).toHaveLength(1);
  });
  it("says so when the allergy no longer exists", () => {
    expect(markAllergyInError(phone.space, "missing", "x", "Bola")).toEqual({
      ok: false,
      error: "This record no longer exists.",
    });
  });
});

describe("activeAllergies", () => {
  it("lists the patient's allergies not entered in error, in a stable order", () => {
    const a = add("A");
    const b = add("B");
    const c = add("C");
    markAllergyInError(phone.space, b, "oops", "Bola");
    const other = registerPatient(phone.space, { fullName: "Other", village: "V", worker: "Ada" });
    if (!other.ok) throw new Error("x");
    addAllergy(phone.space, other.value, { substance: "Dust", worker: "Ada" });
    const all = allergies().all();
    const ids = activeAllergies(all, patientId).map((x) => x.id);
    expect(ids.sort()).toEqual([a, c].sort());
    expect(activeAllergies([...all].reverse(), patientId).map((x) => x.id)).toEqual(activeAllergies(all, patientId).map((x) => x.id));
  });
});
