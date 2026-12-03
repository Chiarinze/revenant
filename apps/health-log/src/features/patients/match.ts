import { normalizeKey } from "@revenant/core";

/** Only the fields matching needs, so it works on any patient snapshot. */
export interface Matchable {
  id: string;
  fullName: string;
  village: string;
}

/**
 * Two patients with the same key might be the same person. Names and villages
 * are compared by `normalizeKey`, which ignores case, spaces, punctuation and accents.
 */
export function patientMatchKey(fullName: string, village: string): string {
  return `${normalizeKey(fullName)}|${normalizeKey(village)}`;
}

/** IDs of every patient whose match key is shared by two or more patients. */
export function findPossibleDuplicates(patients: readonly Matchable[]): Set<string> {
  const byKey = new Map<string, string[]>();
  for (const p of patients) {
    const key = patientMatchKey(p.fullName, p.village);
    const ids = byKey.get(key);
    if (ids === undefined) byKey.set(key, [p.id]);
    else ids.push(p.id);
  }
  const duplicates = new Set<string>();
  for (const ids of byKey.values()) {
    if (ids.length >= 2) for (const id of ids) duplicates.add(id);
  }
  return duplicates;
}

/**
 * Patients whose normalised name or village contains the normalised query.
 * An empty query (or one with no letters or digits) matches everyone.
 */
export function searchPatients<T extends Matchable>(patients: readonly T[], query: string): T[] {
  const q = normalizeKey(query);
  if (q === "") return [...patients];
  return patients.filter(
    (p) => normalizeKey(p.fullName).includes(q) || normalizeKey(p.village).includes(q),
  );
}
