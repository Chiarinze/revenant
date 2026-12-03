/**
 * The phone's local calendar date as `YYYY-MM-DD`.
 *
 * Built from the local year, month and day, never from `toISOString()`: that
 * gives the UTC date, which is still yesterday in Lagos between 00:00 and 01:00.
 * Every screen, action and helper that needs today's date takes it from here.
 */
export function today(now: Date = new Date()): string {
  return formatLocal(now);
}

/**
 * The date `days` days from `date` (negative for earlier), both `YYYY-MM-DD`.
 * Plain calendar arithmetic on the digits, with no time zone or clock involved.
 */
export function addDays(date: string, days: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const moved = new Date(Date.UTC(y, m - 1, d + days));
  const year = String(moved.getUTCFullYear()).padStart(4, "0");
  const month = String(moved.getUTCMonth() + 1).padStart(2, "0");
  const day = String(moved.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLocal(now: Date): string {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
