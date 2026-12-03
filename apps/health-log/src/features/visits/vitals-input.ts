import { EMPTY_VITALS, formatTenths, parseTenths, parseWhole, validateVitals, type Vitals } from "./vitals";

/** What the person typed for each vital sign. Empty text means "not taken". */
export interface VitalsText {
  temperatureTenthsC: string;
  systolic: string;
  diastolic: string;
  pulse: string;
  weightTenthsKg: string;
}

export const EMPTY_VITALS_TEXT: VitalsText = {
  temperatureTenthsC: "",
  systolic: "",
  diastolic: "",
  pulse: "",
  weightTenthsKg: "",
};

export type VitalsErrors = Partial<Record<keyof Vitals, string>>;

const KEYS: (keyof Vitals)[] = ["temperatureTenthsC", "systolic", "diastolic", "pulse", "weightTenthsKg"];

/** Temperature and weight are read in tenths. Systolic, diastolic and pulse are whole numbers only. */
const WHOLE: ReadonlySet<keyof Vitals> = new Set<keyof Vitals>(["systolic", "diastolic", "pulse"]);

/**
 * Turns typed text into stored numbers, with one message per field that is
 * wrong. Systolic, diastolic and pulse go through `parseWhole`, never
 * `parseTenths`. Fields left empty are `null`. `vitals` holds the readings
 * that parsed, even when another field has an error.
 */
export function parseVitalsText(text: VitalsText): { vitals: Vitals; errors: VitalsErrors } {
  const vitals: Vitals = { ...EMPTY_VITALS };
  const errors: VitalsErrors = {};
  for (const key of KEYS) {
    const typed = text[key].trim();
    if (typed === "") continue;
    const parsed = WHOLE.has(key) ? parseWhole(typed) : parseTenths(typed);
    if (!parsed.ok) {
      errors[key] = parsed.error;
      continue;
    }
    const alone = validateVitals({ ...EMPTY_VITALS, [key]: parsed.value });
    if (!alone.ok) {
      errors[key] = alone.error;
      continue;
    }
    vitals[key] = parsed.value;
  }
  if (errors.systolic === undefined && errors.diastolic === undefined) {
    const pair = validateVitals({ ...EMPTY_VITALS, systolic: vitals.systolic, diastolic: vitals.diastolic });
    if (!pair.ok) errors.diastolic = pair.error;
  }
  return { vitals, errors };
}

/** Typed text for readings already stored, for an edit form. */
export function vitalsToText(v: Vitals): VitalsText {
  const tenths = (n: number | null) => (n === null ? "" : formatTenths(n));
  const whole = (n: number | null) => (n === null ? "" : String(n));
  return {
    temperatureTenthsC: tenths(v.temperatureTenthsC),
    systolic: whole(v.systolic),
    diastolic: whole(v.diastolic),
    pulse: whole(v.pulse),
    weightTenthsKg: tenths(v.weightTenthsKg),
  };
}
