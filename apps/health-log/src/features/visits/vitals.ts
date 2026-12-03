import { fail, ok, type Result } from "../../lib/result";

/**
 * Vitals as stored: whole numbers, or `null` when not taken.
 * Temperature and weight are in tenths, so 37.5 °C is 375.
 */
export interface Vitals {
  temperatureTenthsC: number | null;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  weightTenthsKg: number | null;
}

export const EMPTY_VITALS: Vitals = {
  temperatureTenthsC: null,
  systolic: null,
  diastolic: null,
  pulse: null,
  weightTenthsKg: null,
};

/**
 * Reads "37.5" as 375 by working on the digits. Floating-point multiplication
 * is never used, because 37.5 * 10 style sums can come out a hair off.
 * Accepts whole numbers ("37") and one decimal place. Anything else is an error.
 */
export function parseTenths(text: string): Result<number> {
  const trimmed = text.trim();
  if (trimmed === "") return fail("Enter a number.");
  const match = /^(\d{1,6})(?:\.(\d))?$/.exec(trimmed);
  if (match === null) return fail("Use digits with at most one decimal place, for example 37.5.");
  const whole = match[1] ?? "0";
  const tenth = match[2] ?? "0";
  return ok(Number(whole) * 10 + Number(tenth));
}

/**
 * Reads systolic, diastolic and pulse text such as "72" as the whole number 72.
 * Digits only: decimals, signs, exponents and spaces inside the number are refused.
 * Use this for those three fields, never `parseTenths`.
 */
export function parseWhole(text: string): Result<number> {
  const trimmed = text.trim();
  if (trimmed === "") return fail("Enter a number.");
  if (!/^\d{1,6}$/.test(trimmed)) return fail("Use whole numbers only, with no decimal point, for example 72.");
  return ok(Number(trimmed));
}
/** 375 becomes "37.5", 300 becomes "30.0". */
export function formatTenths(tenths: number): string {
  const whole = Math.floor(tenths / 10);
  return `${whole}.${tenths - whole * 10}`;
}

interface Range {
  label: string;
  unit: string;
  min: number;
  max: number;
  tenths: boolean;
}

const RANGES: Record<keyof Vitals, Range> = {
  temperatureTenthsC: { label: "Temperature", unit: "°C", min: 300, max: 450, tenths: true },
  systolic: { label: "Systolic blood pressure", unit: "mmHg", min: 50, max: 260, tenths: false },
  diastolic: { label: "Diastolic blood pressure", unit: "mmHg", min: 30, max: 160, tenths: false },
  pulse: { label: "Pulse", unit: "beats per minute", min: 20, max: 250, tenths: false },
  weightTenthsKg: { label: "Weight", unit: "kg", min: 5, max: 3000, tenths: true },
};

const FIELD_ORDER: (keyof Vitals)[] = [
  "temperatureTenthsC",
  "systolic",
  "diastolic",
  "pulse",
  "weightTenthsKg",
];

function show(range: Range, n: number): string {
  return range.tenths ? formatTenths(n) : String(n);
}

/**
 * Checks each reading that was taken. Possible ranges: temperature 30.0 to
 * 45.0 °C, systolic 50 to 260, diastolic 30 to 160, pulse 20 to 250, weight
 * 0.5 to 300.0 kg. Diastolic must be lower than systolic. The message names
 * the value to check.
 */
export function validateVitals(v: Vitals): Result<Vitals> {
  for (const key of FIELD_ORDER) {
    const n = v[key];
    if (n === null) continue;
    const range = RANGES[key];
    if (!Number.isSafeInteger(n) || n < range.min || n > range.max) {
      return fail(
        `${range.label} looks wrong. Check it: it should be between ${show(range, range.min)} and ${show(range, range.max)} ${range.unit}.`,
      );
    }
  }
  if (v.systolic !== null && v.diastolic !== null && v.diastolic >= v.systolic) {
    return fail("Check the blood pressure: the diastolic (lower) number must be lower than the systolic (upper) number.");
  }
  return ok(v);
}

/** Readings that are possible but high for an adult, to highlight. */
export function abnormalVitals(v: Vitals): Set<keyof Vitals> {
  const flagged = new Set<keyof Vitals>();
  if (v.temperatureTenthsC !== null && v.temperatureTenthsC >= 380) flagged.add("temperatureTenthsC");
  if (v.systolic !== null && v.systolic >= 140) flagged.add("systolic");
  if (v.diastolic !== null && v.diastolic >= 90) flagged.add("diastolic");
  if (v.pulse !== null && v.pulse > 100) flagged.add("pulse");
  return flagged;
}
