import { fail, ok, type Result } from "./result";

export const MISSING_RECORD = "This record no longer exists.";

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isValidDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** The worker name that will be recorded as `...By`. Blank is refused. */
export function requireWorker(worker: string): Result<string> {
  const trimmed = worker.trim();
  return trimmed === "" ? fail("Enter your name first, so the record shows who made it.") : ok(trimmed);
}

/** A required text field: trimmed, and not empty. */
export function requireText(text: string, message: string): Result<string> {
  const trimmed = text.trim();
  return trimmed === "" ? fail(message) : ok(trimmed);
}

/** An optional date: `null` or empty gives `null`, otherwise it must be a real date. */
export function optionalDate(text: string | null | undefined, label: string): Result<string | null> {
  if (text === null || text === undefined || text.trim() === "") return ok(null);
  const trimmed = text.trim();
  return isValidDate(trimmed) ? ok(trimmed) : fail(`${label} is not a valid date. Use year-month-day, for example 2026-06-15.`);
}
