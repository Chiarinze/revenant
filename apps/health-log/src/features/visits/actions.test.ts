import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { editVisit, markVisitInError, NOTES_CLASH, recordVisit } from "./actions";
import { registerPatient } from "../patients/actions";
import { parseWhole } from "./vitals";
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
  vi.useRealTimers();
  await phone.space.close();
  await closeRoom();
});

const visits = () => phone.space.collection("visits");
function record(extra: Record<string, unknown> = {}) {
  const r = recordVisit(phone.space, { patientId, place: "home", visitDate: "2026-06-10", worker: "Ada", ...extra });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("recordVisit with typed vitals", () => {
  function whole(text: string): number {
    const r = parseWhole(text);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  }
  it("stores pulse '72' as 72 and systolic '120' as 120", () => {
    const id = record({ pulse: whole("72"), systolic: whole("120"), diastolic: whole("80") });
    expect(visits().get(id)).toMatchObject({ pulse: 72, systolic: 120, diastolic: 80 });
  });
  it("refuses pulse '72.5' before anything is written", () => {
    const before = visits().all().length;
    expect(parseWhole("72.5").ok).toBe(false);
    expect(visits().all().length).toBe(before);
  });
});
describe("recordVisit", () => {
  it("records every field, vitals as whole numbers, and the worker", () => {
    const id = record({
      place: "facility",
      reason: "fever-malaria",
      complaint: " Fever ",
      findings: "Hot",
      diagnosis: "Malaria",
      treatment: "ACT",
      temperatureTenthsC: 385,
      systolic: 120,
      diastolic: 80,
      pulse: 96,
      weightTenthsKg: 625,
      followUpOn: "2026-06-13",
      notes: "Gave ACT",
    });
    expect(visits().get(id)).toMatchObject({
      patientId,
      place: "facility",
      visitDate: "2026-06-10",
      reason: "fever-malaria",
      complaint: "Fever",
      temperatureTenthsC: 385,
      weightTenthsKg: 625,
      followUpOn: "2026-06-13",
      referralId: null,
      recordedBy: "Ada",
      errorBy: null,
      errorReason: null,
      notes: "Gave ACT",
    });
  });
  it("defaults the optional fields", () => {
    const id = record();
    expect(visits().get(id)).toMatchObject({
      reason: "other",
      complaint: "",
      findings: "",
      diagnosis: "",
      treatment: "",
      temperatureTenthsC: null,
      systolic: null,
      followUpOn: null,
      notes: "",
    });
  });
  it("defaults the date to the local date at 00:30 in UTC+1, not the UTC date", () => {
    const tz = process.env["TZ"];
    process.env["TZ"] = "Africa/Lagos";
    try {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 5, 15, 0, 30));
      const r = recordVisit(phone.space, { patientId, place: "home", worker: "Ada" });
      if (!r.ok) throw new Error(r.error);
      expect(visits().get(r.value)?.visitDate).toBe("2026-06-15");
    } finally {
      if (tz === undefined) delete process.env["TZ"];
      else process.env["TZ"] = tz;
    }
  });
  it.each([
    [{ patientId: "" }, "Choose the patient."],
    [{ place: "clinic" }, "Choose home or facility."],
    [{ visitDate: "2026-02-30" }, "The visit date is not a valid date"],
    [{ reason: "x" }, "Choose a reason for the visit."],
    [{ worker: " " }, "Enter your name first"],
    [{ temperatureTenthsC: 451 }, "Temperature looks wrong"],
    [{ systolic: 100, diastolic: 100 }, "Check the blood pressure"],
    [{ followUpOn: "soon" }, "The follow-up date is not a valid date"],
    [{ patientId: "missing" }, "This record no longer exists."],
  ])("refuses %j and writes nothing", (patch, message) => {
    const r = recordVisit(phone.space, { patientId, place: "home", visitDate: "2026-06-10", worker: "Ada", ...(patch as object) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(message);
    expect(visits().all()).toHaveLength(0);
  });
});

describe("editVisit", () => {
  it("corrects fields and checks vitals against the stored ones", () => {
    const id = record({ systolic: 120, diastolic: 80 });
    expect(editVisit(phone.space, id, { diagnosis: "Malaria", pulse: 88, followUpOn: "2026-06-20" }).ok).toBe(true);
    expect(visits().get(id)).toMatchObject({ diagnosis: "Malaria", pulse: 88, systolic: 120, followUpOn: "2026-06-20" });
    const r = editVisit(phone.space, id, { diastolic: 130 });
    expect(r.ok).toBe(false);
    expect(visits().get(id)?.diastolic).toBe(80);
  });
  it("clears a vital and a follow-up date with null", () => {
    const id = record({ pulse: 88, followUpOn: "2026-06-20" });
    editVisit(phone.space, id, { pulse: null, followUpOn: null });
    expect(visits().get(id)).toMatchObject({ pulse: null, followUpOn: null });
  });
  it("edits notes as a minimal change on top of the current text", () => {
    const id = record({ notes: "Chest clear. Gave ORS" });
    const base = visits().get(id)!.notes;
    // Another change lands on this phone first.
    visits().editText(id, "notes", { index: base.length, insert: " and zinc" });
    expect(editVisit(phone.space, id, { notes: "Chest wheeze. Gave ORS" }, base).ok).toBe(true);
    expect(visits().get(id)?.notes).toBe("Chest wheeze. Gave ORS and zinc");
  });
  it("refuses a notes edit that clashes, and writes no fields at all", () => {
    const id = record({ notes: "Review Monday" });
    const base = visits().get(id)!.notes;
    visits().editText(id, "notes", { index: 7, delete: 6, insert: "Tuesday" });
    const before = visits().get(id);
    const r = editVisit(phone.space, id, { notes: "Review Friday", diagnosis: "x" }, base);
    expect(r).toEqual({ ok: false, error: NOTES_CLASH });
    expect(visits().get(id)).toEqual(before);
  });
  it("refuses any edit, notes included, of a visit entered in error, and writes nothing", () => {
    const id = record({ notes: "n" });
    markVisitInError(phone.space, id, "Wrong patient", "Bola");
    const before = visits().get(id);
    expect(editVisit(phone.space, id, { diagnosis: "x" }).ok).toBe(false);
    const notes = editVisit(phone.space, id, { notes: "n more" }, "n");
    expect(notes.ok).toBe(false);
    if (!notes.ok) expect(notes.error).toContain("entered in error");
    expect(visits().get(id)).toEqual(before);
  });
  it("refuses bad input and writes nothing", () => {
    const id = record();
    const before = visits().get(id);
    expect(editVisit(phone.space, id, { diagnosis: "x", visitDate: "bad" }).ok).toBe(false);
    expect(editVisit(phone.space, id, { place: "boat" as never }).ok).toBe(false);
    expect(visits().get(id)).toEqual(before);
  });
  it("says so when the visit no longer exists", () => {
    expect(editVisit(phone.space, "missing", {})).toEqual({ ok: false, error: "This record no longer exists." });
  });
});

describe("markVisitInError", () => {
  it("writes only the fact fields and never removes the visit", () => {
    const id = record();
    const before = visits().get(id);
    expect(markVisitInError(phone.space, id, " Duplicate ", "Bola").ok).toBe(true);
    expect(visits().get(id)).toEqual({ ...before, errorBy: "Bola", errorReason: "Duplicate" });
    expect(visits().all()).toHaveLength(1);
  });
  it("needs a reason and refuses a second marking", () => {
    const id = record();
    expect(markVisitInError(phone.space, id, " ", "Bola").ok).toBe(false);
    markVisitInError(phone.space, id, "First", "Bola");
    expect(markVisitInError(phone.space, id, "Second", "Chidi").ok).toBe(false);
    expect(visits().get(id)).toMatchObject({ errorBy: "Bola", errorReason: "First" });
  });
  it("says so when the visit no longer exists", () => {
    expect(markVisitInError(phone.space, "missing", "x", "Bola").ok).toBe(false);
  });
});
