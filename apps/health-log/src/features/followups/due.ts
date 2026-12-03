export interface FollowUpPatient {
  id: string;
}

export interface FollowUpVisit {
  id: string;
  patientId: string;
  visitDate: string;
  followUpOn: string | null;
  errorBy: string | null;
}

export interface FollowUpDue {
  patientId: string;
  followUpOn: string;
  daysOverdue: number;
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. Uses UTC day numbers, so no time zone or clock is involved. */
export function daysBetween(from: string, to: string): number {
  const day = (s: string): number => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000;
  };
  return Math.round(day(to) - day(from));
}

/**
 * Patients whose latest visit asks for a follow-up on or before `today`.
 *
 * The latest visit is the one with the newest `visitDate` among visits not
 * entered in error. On the same date the visit with the greater ID counts as
 * later (plain `<`), so every phone picks the same one. Only that visit's
 * `followUpOn` matters: a newer visit with no follow-up date clears the patient.
 * Sorted by most overdue, then patient ID.
 */
export function followUpsDue(
  patients: readonly FollowUpPatient[],
  visits: readonly FollowUpVisit[],
  today: string,
): FollowUpDue[] {
  const latest = new Map<string, FollowUpVisit>();
  for (const v of visits) {
    if (v.errorBy !== null) continue;
    const current = latest.get(v.patientId);
    if (
      current === undefined ||
      current.visitDate < v.visitDate ||
      (current.visitDate === v.visitDate && current.id < v.id)
    ) {
      latest.set(v.patientId, v);
    }
  }
  const due: FollowUpDue[] = [];
  for (const patient of patients) {
    const visit = latest.get(patient.id);
    if (visit === undefined || visit.followUpOn === null || visit.followUpOn > today) continue;
    due.push({
      patientId: patient.id,
      followUpOn: visit.followUpOn,
      daysOverdue: daysBetween(visit.followUpOn, today),
    });
  }
  due.sort((a, b) =>
    a.daysOverdue !== b.daysOverdue
      ? b.daysOverdue - a.daysOverdue
      : a.patientId < b.patientId
        ? -1
        : a.patientId > b.patientId
          ? 1
          : 0,
  );
  return due;
}
