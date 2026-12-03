import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import type { Team } from "../../space/open-team";
import { card, errorBox, primaryButton, secondaryButton, textInput } from "../ui/styles";
import { createReferral, type Urgency } from "./actions";

export interface ReferralFormProps {
  space: Team;
  worker: string;
  patientId: string;
  /** The visit this referral comes from, if any. */
  fromVisitId?: string | null;
  onDone: (referralId: string) => void;
  onCancel: () => void;
}

/** Refer a patient to a facility: a reason and how urgent it is. */
export function ReferralForm({ space, worker, patientId, fromVisitId = null, onDone, onCancel }: ReferralFormProps) {
  const [reason, setReason] = useState("");
  const [urgency, setUrgency] = useState<Urgency>("routine");
  const [error, setError] = useState<string | undefined>(undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = createReferral(space, { patientId, fromVisitId, reason, urgency, worker });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.value);
  }

  return (
    <form onSubmit={submit} aria-label="Refer to facility" className={`${card} flex flex-col gap-3`}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Reason for referral</span>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Urgency</span>
        <select value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)} className={textInput}>
          <option value="routine">Routine</option>
          <option value="urgent">Urgent</option>
        </select>
      </label>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save referral
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
