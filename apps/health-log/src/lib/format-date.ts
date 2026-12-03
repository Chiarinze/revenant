const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/**
 * Shows a stored `YYYY-MM-DD` date as "23 Nov 2026". Built from the digits of
 * the text, with no `Date`, no time zone and no `toISOString()`, so the day
 * never shifts. Text that is not a date is returned unchanged.
 */
export function formatDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return date;
  const month = MONTHS[Number(match[2]) - 1];
  if (month === undefined) return date;
  return `${Number(match[3])} ${month} ${match[1]}`;
}
