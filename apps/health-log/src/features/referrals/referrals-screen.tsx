import { useMemo, useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { usePatients, useReferrals, useVisits, type Referral } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import type { Team } from "../../space/open-team";
import { RecordSyncBadge } from "../status/sync-badge";
import { card, dangerButton, errorBox, secondaryButton, textInput } from "../ui/styles";
import { acknowledgeReferral, cancelReferral } from "./actions";
import { orderReferrals } from "./order";
import { referralStatus, type ReferralStatus } from "./status";

export const STATUS_LABEL: Record<ReferralStatus, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  arrived: "Arrived",
  cancelled: "Cancelled",
};

const CHIP: Record<ReferralStatus, string> = {
  open: "bg-sky-100 text-sky-900",
  acknowledged: "bg-indigo-100 text-indigo-900",
  arrived: "bg-green-100 text-green-900",
  cancelled: "bg-slate-200 text-slate-800",
};

/** The status as a word in a coloured chip, so colour is never the only signal. */
export function StatusChip({ status }: { status: ReferralStatus }) {
  return (
    <span className={`inline-flex min-h-6 items-center rounded-full px-2 text-xs font-bold ${CHIP[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export interface ReferralsScreenProps {
  space: Team;
  /** This phone's worker name. */
  worker: string;
  onOpenPatient: (id: string) => void;
}

/** Referrals in order: waiting first, urgent before routine, oldest first. */
export function ReferralsScreen({ space, worker, onOpenPatient }: ReferralsScreenProps) {
  const referrals = useReferrals(space);
  const visits = useVisits(space);
  const patients = usePatients(space);
  const ordered = useMemo(() => orderReferrals(referrals, visits), [referrals, visits]);
  const names = useMemo(() => new Map(patients.map((p) => [p.id, p.fullName])), [patients]);

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="referrals-title">
      <h1 id="referrals-title" className="text-2xl font-bold">
        Referrals
      </h1>
      {ordered.length === 0 ? (
        <p className="text-slate-700">No referrals yet. Refer a patient from their page or from a visit.</p>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-2 lg:grid-cols-2">
          {ordered.map((r) => (
            <li key={r.id}>
              <ReferralRow
                space={space}
                worker={worker}
                referral={r}
                status={referralStatus(r, visits)}
                patientName={names.get(r.patientId) ?? "Unknown patient"}
                onOpenPatient={onOpenPatient}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ReferralRowProps {
  space: Team;
  worker: string;
  referral: Referral;
  status: ReferralStatus;
  patientName: string;
  onOpenPatient: (id: string) => void;
}

function ReferralRow({ space, worker, referral, status, patientName, onOpenPatient }: ReferralRowProps) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const waiting = status === "open" || status === "acknowledged";

  function acknowledge() {
    const result = acknowledgeReferral(space, referral.id, worker);
    setError(result.ok ? undefined : result.error);
  }

  function submitCancel(event: FormEvent) {
    event.preventDefault();
    const result = cancelReferral(space, referral.id, reason, worker);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(undefined);
    setCancelling(false);
  }

  return (
    <article className={`${card} flex flex-col gap-2`} aria-label={`Referral for ${patientName}`}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={status} />
        <span
          className={`inline-flex min-h-6 items-center rounded-full px-2 text-xs font-bold ${
            referral.urgency === "urgent" ? "bg-red-100 text-red-900" : "bg-slate-100 text-slate-800"
          }`}
        >
          {referral.urgency === "urgent" ? "Urgent" : "Routine"}
        </span>
        <RecordSyncBadge space={space} collection="referrals" id={referral.id} />
      </div>
      <button
        type="button"
        onClick={() => onOpenPatient(referral.patientId)}
        className="min-h-12 text-left text-lg font-bold underline"
      >
        {patientName}
      </button>
      <p className="text-base">{referral.reason}</p>
      <p className="text-sm text-slate-700">
        Referred {formatDate(referral.referredOn)} by {referral.referredBy}
        {referral.acknowledgedBy !== null && ` · acknowledged by ${referral.acknowledgedBy}`}
        {referral.cancelledBy !== null && ` · cancelled by ${referral.cancelledBy}: ${referral.cancelReason ?? ""}`}
      </p>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      {waiting && !cancelling && (
        <div className="flex flex-wrap gap-2">
          {status === "open" && (
            <button type="button" className={secondaryButton} onClick={acknowledge}>
              <Check aria-hidden="true" size={20} />
              Acknowledge
            </button>
          )}
          <button type="button" className={dangerButton} onClick={() => setCancelling(true)}>
            <X aria-hidden="true" size={20} />
            Cancel referral
          </button>
        </div>
      )}
      {waiting && cancelling && (
        <form onSubmit={submitCancel} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Why is it cancelled?</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={textInput} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className={dangerButton}>
              Confirm cancel
            </button>
            <button type="button" className={secondaryButton} onClick={() => setCancelling(false)}>
              Keep referral
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
