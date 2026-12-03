import { useMemo } from "react";
import { usePatients, useVisits } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import { today } from "../../lib/today";
import type { Team } from "../../space/open-team";
import { card } from "../ui/styles";
import { followUpsDue } from "./due";

export interface FollowUpsScreenProps {
  space: Team;
  onOpenPatient: (id: string) => void;
  /** Today's local date. Defaults to `today()`. */
  day?: string;
}

/** "1 day overdue", "5 days overdue" or "due today". */
export function overdueText(days: number): string {
  if (days <= 0) return "due today";
  return days === 1 ? "1 day overdue" : `${days} days overdue`;
}

/** Patients whose latest visit set a follow-up date that has arrived. */
export function FollowUpsScreen({ space, onOpenPatient, day }: FollowUpsScreenProps) {
  const patients = usePatients(space);
  const visits = useVisits(space);
  const current = day ?? today();
  const due = useMemo(() => followUpsDue(patients, visits, current), [patients, visits, current]);
  const byId = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="followups-title">
      <h1 id="followups-title" className="text-2xl font-bold">
        Follow-ups
      </h1>
      {due.length === 0 ? (
        <p className="text-slate-700">No follow-ups are due. Patients appear here when their follow-up date arrives.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {due.map((d) => {
            const patient = byId.get(d.patientId);
            if (patient === undefined) return null;
            return (
              <li key={d.patientId}>
                <button
                  type="button"
                  onClick={() => onOpenPatient(d.patientId)}
                  className={`${card} flex min-h-16 w-full flex-col gap-1 text-left`}
                >
                  <span className="text-lg font-bold">{patient.fullName}</span>
                  <span className="text-sm text-slate-700">{patient.village}</span>
                  <span className="text-sm font-semibold text-red-800">
                    {overdueText(d.daysOverdue)} · follow-up was {formatDate(d.followUpOn)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
