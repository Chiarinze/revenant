import { useMemo, useState, type FormEvent } from "react";
import { Ban, Check, Pencil } from "lucide-react";
import { useAllergies, type Allergy } from "../../hooks/useSpace";
import type { Team } from "../../space/open-team";
import { RecordSyncBadge } from "../status/sync-badge";
import { card, dangerButton, errorBox, primaryButton, secondaryButton, textInput } from "../ui/styles";
import { activeAllergies, addAllergy, editAllergy, markAllergyInError, type Severity } from "./actions";

const SEVERITIES: Severity[] = ["unknown", "mild", "moderate", "severe"];
const SEVERITY_LABEL: Record<Severity, string> = {
  unknown: "Not known",
  mild: "Mild",
  moderate: "Moderate",
  severe: "Severe",
};

export interface AllergyAddFormProps {
  space: Team;
  worker: string;
  patientId: string;
  onDone: () => void;
  onCancel: () => void;
}

/** Add an allergy: the substance, and optionally the reaction and how severe it is. */
export function AllergyAddForm({ space, worker, patientId, onDone, onCancel }: AllergyAddFormProps) {
  const [substance, setSubstance] = useState("");
  const [reaction, setReaction] = useState("");
  const [severity, setSeverity] = useState<Severity>("unknown");
  const [error, setError] = useState<string | undefined>(undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = addAllergy(space, patientId, { substance, reaction, severity, worker });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="Add an allergy" className={`${card} flex flex-col gap-3`}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Allergic to</span>
        <input type="text" value={substance} onChange={(e) => setSubstance(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Reaction (optional)</span>
        <input type="text" value={reaction} onChange={(e) => setReaction(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Severity</span>
        <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={textInput}>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {SEVERITY_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save allergy
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

export interface AllergyListProps {
  space: Team;
  worker: string;
  patientId: string;
}

/**
 * The patient's allergies for managing (the red summary lives on the patient
 * screen): active ones first, with Correct and "Entered in error" controls. Allergies entered in error are read-only: struck through
 * with their reason and no controls.
 */
export function AllergyList({ space, worker, patientId }: AllergyListProps) {
  const all = useAllergies(space);
  const active = useMemo(() => activeAllergies(all, patientId), [all, patientId]);
  const inError = useMemo(
    () => all.filter((a) => a.patientId === patientId && a.errorBy !== null).sort((a, b) => (a.id < b.id ? -1 : 1)),
    [all, patientId],
  );

  return (
    <section aria-label="Allergy list" className="flex flex-col gap-2">
      {active.length === 0 && inError.length === 0 && <p className="text-slate-700">No allergies to manage.</p>}
      {active.map((a) => (
        <ActiveAllergyRow key={a.id} space={space} worker={worker} allergy={a} />
      ))}
      {inError.map((a) => (
        <div key={a.id} className={`${card} text-slate-600`} data-entered-in-error="true">
          <p className="line-through">
            {a.substance}
            {a.reaction !== null && ` · ${a.reaction}`}
          </p>
          <p className="text-sm font-semibold">
            Entered in error by {a.errorBy}: {a.errorReason}
          </p>
        </div>
      ))}
    </section>
  );
}

function ActiveAllergyRow({ space, worker, allergy }: { space: Team; worker: string; allergy: Allergy }) {
  const [mode, setMode] = useState<"view" | "correct" | "error">("view");
  const [substance, setSubstance] = useState(allergy.substance);
  const [reaction, setReaction] = useState(allergy.reaction ?? "");
  const [severity, setSeverity] = useState<Severity>(allergy.severity);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  function saveCorrection(event: FormEvent) {
    event.preventDefault();
    const result = editAllergy(space, allergy.id, { substance, reaction, severity });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(undefined);
    setMode("view");
  }

  function saveError(event: FormEvent) {
    event.preventDefault();
    const result = markAllergyInError(space, allergy.id, reason, worker);
    if (!result.ok) setError(result.error);
  }

  return (
    <div className={`${card} flex flex-col gap-2`} aria-label={`Allergy: ${allergy.substance}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-bold">{allergy.substance}</span>
        <RecordSyncBadge space={space} collection="allergies" id={allergy.id} />
      </div>
      <p className="text-sm text-slate-700">
        {allergy.reaction ?? "Reaction not recorded"} · severity {allergy.severity} · added by {allergy.recordedBy}
      </p>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      {mode === "view" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} onClick={() => setMode("correct")}>
            <Pencil aria-hidden="true" size={20} />
            Correct
          </button>
          <button type="button" className={dangerButton} onClick={() => setMode("error")}>
            <Ban aria-hidden="true" size={20} />
            Entered in error
          </button>
        </div>
      )}
      {mode === "correct" && (
        <form onSubmit={saveCorrection} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Allergic to</span>
            <input type="text" value={substance} onChange={(e) => setSubstance(e.target.value)} className={textInput} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Reaction</span>
            <input type="text" value={reaction} onChange={(e) => setReaction(e.target.value)} className={textInput} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Severity</span>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={textInput}>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" className={primaryButton}>
              <Check aria-hidden="true" size={22} />
              Save correction
            </button>
            <button type="button" className={secondaryButton} onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {mode === "error" && (
        <form onSubmit={saveError} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Why was this entered in error?</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={textInput} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className={dangerButton}>
              <Ban aria-hidden="true" size={20} />
              Confirm entered in error
            </button>
            <button type="button" className={secondaryButton} onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
