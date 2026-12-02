/**
 * Unit words in text: "1 bag", "0 bags", "6 bags". Units are whatever the
 * trader typed, so the rules are simple English and leave short forms such as
 * "kg" alone.
 */
export function pluralUnit(count: number, unit: string): string {
  const word = unit.trim();
  if (Math.abs(count) === 1) return word;
  // Short forms (kg, g, l) are the same in the plural.
  if (word.length <= 2) return word;
  const lower = word.toLowerCase();
  // Already plural, for example "pairs". "glass" and "class" are not.
  if (lower.endsWith("s") && !lower.endsWith("ss")) return word;
  if (/(ss|x|z|ch|sh)$/.test(lower)) return `${word}es`;
  if (/[^aeiou]y$/.test(lower)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

/** A count with its unit, for example `6 bags`. */
export function formatQuantity(count: number, unit: string): string {
  return `${count} ${pluralUnit(count, unit)}`;
}
