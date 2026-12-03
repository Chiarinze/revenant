import { useMemo } from "react";
import { useVisits } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import type { Team } from "../../space/open-team";
import { RecordSyncBadge } from "../status/sync-badge";
import { card } from "../ui/styles";
import { PLACE_LABELS, REASON_LABELS } from "../visits/visit-fields";
import { VitalsView } from "../visits/vitals-view";
import { groupVisitsByPatient, orderTimeline } from "./order";

export interface TimelineProps {
  space: Team;
  patientId: string;
  onOpenVisit: (visitId: string) => void;
}

/**
 * The patient's visits, newest first, the same on every phone. A visit
 * entered in error stays in the list, struck through.
 */
export function Timeline({ space, patientId, onOpenVisit }: TimelineProps) {
  const visits = useVisits(space);
  const mine = useMemo(() => orderTimeline(groupVisitsByPatient(visits).get(patientId) ?? []), [visits, patientId]);

  if (mine.length === 0) return <p className="text-slate-700">No visits recorded yet.</p>;
  return (
    <ol aria-label="Visit timeline" className="flex flex-col gap-2">
      {mine.map((v) => {
        const wrong = v.errorBy !== null;
        return (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => onOpenVisit(v.id)}
              data-entered-in-error={wrong ? "true" : undefined}
              className={`${card} flex min-h-16 w-full flex-col gap-1 text-left`}
            >
              <span className={`flex flex-wrap items-center gap-2 ${wrong ? "text-slate-500 line-through" : ""}`}>
                <span className="text-base font-bold">{formatDate(v.visitDate)}</span>
                <span className="text-base">{PLACE_LABELS[v.place]}</span>
                <span className="text-base">· {REASON_LABELS[v.reason]}</span>
              </span>
              <span className="text-sm text-slate-700">By {v.recordedBy}</span>
              {wrong ? (
                <span className="text-sm font-semibold text-slate-700">
                  Entered in error: {v.errorReason}
                </span>
              ) : (
                <VitalsView vitals={v} />
              )}
              <span>
                <RecordSyncBadge space={space} collection="visits" id={v.id} />
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
