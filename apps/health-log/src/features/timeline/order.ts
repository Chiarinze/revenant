export interface TimelineVisit {
  id: string;
  patientId: string;
  visitDate: string;
}

/**
 * Newest visit first. Visits on the same date are ordered by ID ascending,
 * with plain `<` (never `localeCompare`), so every phone shows the same order.
 */
export function orderTimeline<T extends TimelineVisit>(visits: readonly T[]): T[] {
  return [...visits].sort((a, b) => {
    if (a.visitDate !== b.visitDate) return a.visitDate < b.visitDate ? 1 : -1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Each patient's visits in timeline order, keyed by patient ID. */
export function groupVisitsByPatient<T extends TimelineVisit>(visits: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const v of orderTimeline(visits)) {
    const list = groups.get(v.patientId);
    if (list === undefined) groups.set(v.patientId, [v]);
    else list.push(v);
  }
  return groups;
}
