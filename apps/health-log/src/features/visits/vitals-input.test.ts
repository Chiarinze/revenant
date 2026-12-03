import { describe, it, expect } from "vitest";
import { EMPTY_VITALS_TEXT, parseVitalsText, vitalsToText } from "./vitals-input";

const t = (patch: Partial<typeof EMPTY_VITALS_TEXT>) => ({ ...EMPTY_VITALS_TEXT, ...patch });

describe("parseVitalsText", () => {
  it("leaves empty fields as null", () => {
    expect(parseVitalsText(EMPTY_VITALS_TEXT)).toEqual({
      vitals: { temperatureTenthsC: null, systolic: null, diastolic: null, pulse: null, weightTenthsKg: null },
      errors: {},
    });
  });

  it("stores pulse '72' as 72 and systolic '120' as 120, and tenths for temperature and weight", () => {
    const { vitals, errors } = parseVitalsText(
      t({ pulse: "72", systolic: "120", diastolic: "80", temperatureTenthsC: "37.5", weightTenthsKg: "62.5" }),
    );
    expect(errors).toEqual({});
    expect(vitals).toEqual({ temperatureTenthsC: 375, systolic: 120, diastolic: 80, pulse: 72, weightTenthsKg: 625 });
  });

  it("refuses a decimal pulse, systolic or diastolic", () => {
    for (const key of ["pulse", "systolic", "diastolic"] as const) {
      const { vitals, errors } = parseVitalsText(t({ [key]: "72.5" }));
      expect(errors[key]).toContain("whole numbers");
      expect(vitals[key]).toBeNull();
    }
  });

  it("names the field when a reading is out of range", () => {
    const { errors } = parseVitalsText(t({ temperatureTenthsC: "45.1", pulse: "19", systolic: "261" }));
    expect(errors.temperatureTenthsC).toContain("Temperature");
    expect(errors.pulse).toContain("Pulse");
    expect(errors.systolic).toContain("Systolic");
  });

  it("flags the diastolic number when it is not lower than the systolic", () => {
    const { errors } = parseVitalsText(t({ systolic: "90", diastolic: "90" }));
    expect(errors.diastolic).toContain("diastolic");
    expect(errors.systolic).toBeUndefined();
  });

  it("accepts the boundaries", () => {
    const { errors } = parseVitalsText(
      t({ temperatureTenthsC: "30.0", systolic: "50", diastolic: "30", pulse: "250", weightTenthsKg: "0.5" }),
    );
    expect(errors).toEqual({});
  });

  it("refuses text such as 'abc' and two decimal places for temperature", () => {
    const { errors } = parseVitalsText(t({ temperatureTenthsC: "37.55", pulse: "abc" }));
    expect(errors.temperatureTenthsC).toBeDefined();
    expect(errors.pulse).toBeDefined();
  });
});

describe("vitalsToText", () => {
  it("round-trips stored readings", () => {
    const stored = { temperatureTenthsC: 375, systolic: 120, diastolic: 80, pulse: 72, weightTenthsKg: 625 };
    expect(parseVitalsText(vitalsToText(stored)).vitals).toEqual(stored);
    expect(vitalsToText({ ...stored, pulse: null }).pulse).toBe("");
  });
});
