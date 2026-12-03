/**
 * The phone's local calendar date as `YYYY-MM-DD`.
 *
 * Built from the local year, month and day, never from `toISOString()`: that
 * gives the UTC date, which is still yesterday in Lagos between 00:00 and 01:00.
 * Every screen, action and helper that needs today's date takes it from here.
 */
export function today(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
