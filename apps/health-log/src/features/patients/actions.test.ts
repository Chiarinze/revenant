import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { editPatient, registerPatient } from "./actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";

let closeRoom: () => Promise<void>;
let phone: Phone;
const TODAY = "2026-06-15";

beforeEach(async () => {
  resetIndexedDb();
  const made = await createRoom();
  closeRoom = made.close;
  phone = await openPhone(made.room);
});
afterEach(async () => {
  await phone.space.close();
  await closeRoom();
});

const patients = () => phone.space.collection("patients");
const base = { fullName: "Musa Ibrahim", village: "Kano", worker: "Ada", today: TODAY };

describe("registerPatient", () => {
  it("registers with a birth date", () => {
    const r = registerPatient(phone.space, { ...base, sex: "male", birthDate: "1990-03-02", phone: " 0803 " });
    if (!r.ok) throw new Error(r.error);
    expect(patients().get(r.value)).toMatchObject({
      fullName: "Musa Ibrahim",
      village: "Kano",
      sex: "male",
      birthDate: "1990-03-02",
      birthYear: null,
      ageEstimated: false,
      phone: "0803",
      registeredBy: "Ada",
      registeredOn: TODAY,
    });
  });
  it("stores an estimated age as a birth year and marks it estimated", () => {
    const r = registerPatient(phone.space, { ...base, ageYears: 34 });
    if (!r.ok) throw new Error(r.error);
    expect(patients().get(r.value)).toMatchObject({ birthDate: null, birthYear: 1992, ageEstimated: true });
  });
  it("defaults sex to unrecorded, and phone and age to null", () => {
    const r = registerPatient(phone.space, base);
    if (!r.ok) throw new Error(r.error);
    expect(patients().get(r.value)).toMatchObject({
      sex: "unrecorded",
      phone: null,
      birthDate: null,
      birthYear: null,
      ageEstimated: false,
    });
  });
  it("treats a blank phone as no phone", () => {
    const r = registerPatient(phone.space, { ...base, phone: "   " });
    if (!r.ok) throw new Error(r.error);
    expect(patients().get(r.value)?.phone).toBeNull();
  });
  it("never merges two patients with the same name and village", () => {
    const a = registerPatient(phone.space, base);
    const b = registerPatient(phone.space, base);
    if (!a.ok || !b.ok) throw new Error("failed");
    expect(a.value).not.toBe(b.value);
    expect(patients().all()).toHaveLength(2);
  });
  it.each([
    [{ fullName: "  " }, "Enter the patient's full name."],
    [{ village: "" }, "Enter the village or address."],
    [{ worker: " " }, "Enter your name first, so the record shows who made it."],
    [{ birthDate: "1990-02-30" }, "The date of birth is not a valid date"],
    [{ birthDate: "2027-01-01" }, "The date of birth cannot be in the future."],
    [{ ageYears: -1 }, "The age must be a whole number from 0 to 120."],
    [{ ageYears: 121 }, "The age must be a whole number from 0 to 120."],
    [{ ageYears: 3.5 }, "The age must be a whole number from 0 to 120."],
  ])("refuses %j and writes nothing", (patch, message) => {
    const r = registerPatient(phone.space, { ...base, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(message);
    expect(patients().all()).toHaveLength(0);
  });
});

describe("editPatient", () => {
  function make() {
    const r = registerPatient(phone.space, { ...base, birthDate: "1990-03-02" });
    if (!r.ok) throw new Error(r.error);
    return r.value;
  }
  it("corrects details and leaves who registered them alone", () => {
    const id = make();
    expect(editPatient(phone.space, id, { fullName: "Musa Ibrahim Sani", village: "Jos", sex: "male", phone: "080" }).ok).toBe(true);
    expect(patients().get(id)).toMatchObject({
      fullName: "Musa Ibrahim Sani",
      village: "Jos",
      phone: "080",
      registeredBy: "Ada",
      registeredOn: TODAY,
    });
  });
  it("switches from a birth date to an estimated age", () => {
    const id = make();
    editPatient(phone.space, id, { birthDate: null, ageYears: 40, today: TODAY });
    expect(patients().get(id)).toMatchObject({ birthDate: null, birthYear: 1986, ageEstimated: true });
  });
  it("clears the phone number", () => {
    const id = make();
    editPatient(phone.space, id, { phone: "080" });
    editPatient(phone.space, id, { phone: "" });
    expect(patients().get(id)?.phone).toBeNull();
  });
  it("refuses bad input and changes nothing", () => {
    const id = make();
    const before = patients().get(id);
    expect(editPatient(phone.space, id, { fullName: " " }).ok).toBe(false);
    expect(editPatient(phone.space, id, { village: "Jos", ageYears: 500 }).ok).toBe(false);
    expect(patients().get(id)).toEqual(before);
  });
  it("says so when the patient no longer exists", () => {
    expect(editPatient(phone.space, "missing", { village: "Jos" })).toEqual({
      ok: false,
      error: "This record no longer exists.",
    });
  });
});
