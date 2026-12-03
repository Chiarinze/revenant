import { useMemo, useState, type FormEvent } from "react";
import { Check, Send } from "lucide-react";
import { useAllergies, useReferrals, useVisits } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import { today } from "../../lib/today";
import type { Team } from "../../space/open-team";
import { activeAllergies } from "../allergies/actions";
import { AllergyBanner } from "../allergies/allergy-banner";
import { createReferral, linkArrival, type Urgency } from "../referrals/actions";
import { referralStatus } from "../referrals/status";
import { errorBox, primaryButton, secondaryButton, textArea, textInput } from "../ui/styles";
import { recordVisit } from "./actions";
import { draftToValues, newDraft, VisitFields, type VisitDraft } from "./visit-fields";

export interface VisitFormProps {
  space: Team;
  worker: string;
  patientId: string;
  /** Called with the new visit's ID once it is saved. */
  onDone: (visitId: string) => void;
  onCancel: () => void;
  /** Today's local date. Defaults to `today()` from `lib/today.ts`. */
  day?: string;
}

/** Record a home or facility visit. The date starts as today's local date. */
export function VisitForm({ space, worker, patientId, onDone, onCancel, day }: VisitFormProps) {
  const allergies = useAllergies(space);
  const referrals = useReferrals(space);
  const visits = useVisits(space);
  const [draft, setDraft] = useState<VisitDraft>(() => newDraft(day ?? today()));
  const [notes, setNotes] = useState("");
  const [referring, setReferring] = useState(false);
  const [referralReason, setReferralReason] = useState("");
  const [urgency, setUrgency] = useState<Urgency>("routine");
  const [arrivalFor, setArrivalFor] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [savedId, setSavedId] = useState<string | null>(null);

  const active = useMemo(() => activeAllergies(allergies, patientId), [allergies, patientId]);
  const waiting = useMemo(
    () =>
      referrals
        .filter((r) => r.patientId === patientId)
        .filter((r) => {
          const status = referralStatus(r, visits);
          return status === "open" || status === "acknowledged";
        }),
    [referrals, visits, patientId],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    const values = draftToValues(draft);
    if (!values.ok) {
      setError(values.error);
      return;
    }
    if (referring && referralReason.trim() === "") {
      setError("Say why the patient is being referred.");
      return;
    }
    const saved = recordVisit(space, {
      patientId,
      place: draft.place,
      visitDate: draft.visitDate,
      reason: values.reason,
      complaint: draft.complaint,
      findings: draft.findings,
      diagnosis: draft.diagnosis,
      treatment: draft.treatment,
      ...values.vitals,
      followUpOn: draft.followUpOn === "" ? null : draft.followUpOn,
      notes,
      worker,
    });
    if (!saved.ok) {
      setError(saved.error);
      return;
    }
    // The visit is written. Anything that fails after this must not write it twice.
    setSavedId(saved.value);
    if (draft.place === "facility" && arrivalFor !== null) {
      const linked = linkArrival(space, saved.value, arrivalFor);
      if (!linked.ok) {
        setError(`The visit is saved, but it could not be linked to the referral. ${linked.error}`);
        return;
      }
    }
    if (referring) {
      const referral = createReferral(space, {
        patientId,
        fromVisitId: saved.value,
        reason: referralReason,
        urgency,
        worker,
      });
      if (!referral.ok) {
        setError(`The visit is saved, but the referral was not. ${referral.error}`);
        return;
      }
    }
    onDone(saved.value);
  }

  if (savedId !== null && error !== undefined) {
    return (
      <section className="flex flex-col gap-3 px-4 py-4" aria-label="Visit saved">
        <p role="alert" className={errorBox}>
          {error}
        </p>
        <button type="button" className={primaryButton} onClick={() => onDone(savedId)}>
          Open the visit
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 px-4 py-4" aria-labelledby="visit-form-title">
      <h1 id="visit-form-title" className="text-2xl font-bold">
        Record a visit
      </h1>
      <AllergyBanner allergies={active} />
      <VisitFields draft={draft} onChange={setDraft} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Notes</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={textArea} />
      </label>

      {draft.place === "facility" && waiting.length > 0 && (
        <div className="flex flex-col gap-2">
          {waiting.map((r) => (
            <label key={r.id} className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-teal-300 bg-teal-50 p-3">
              <input
                type="checkbox"
                className="h-6 w-6"
                checked={arrivalFor === r.id}
                onChange={(e) => setArrivalFor(e.target.checked ? r.id : null)}
              />
              <span className="font-semibold">This visit is the arrival for the referral from {formatDate(r.referredOn)}</span>
            </label>
          ))}
        </div>
      )}

      {!referring ? (
        <button type="button" className={secondaryButton} onClick={() => setReferring(true)}>
          <Send aria-hidden="true" size={20} />
          Refer to facility
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border-2 border-teal-300 p-3">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Reason for referral</span>
            <input type="text" value={referralReason} onChange={(e) => setReferralReason(e.target.value)} className={textInput} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Urgency</span>
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)} className={textInput}>
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
          <button type="button" className={secondaryButton} onClick={() => setReferring(false)}>
            Do not refer
          </button>
        </div>
      )}

      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save visit
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
