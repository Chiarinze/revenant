import { useState, type FormEvent, type ReactNode } from "react";
import { Ban, Check, Pencil, Send } from "lucide-react";
import { usePatients, useVisits, type Visit } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import type { Team } from "../../space/open-team";
import { ReferralForm } from "../referrals/referral-form";
import { RecordSyncBadge } from "../status/sync-badge";
import { BackButton } from "../ui/back-button";
import { card, dangerButton, errorBox, primaryButton, secondaryButton, textArea, textInput } from "../ui/styles";
import { editVisit, markVisitInError } from "./actions";
import { draftFromVisit, draftToValues, PLACE_LABELS, REASON_LABELS, VisitFields, type VisitDraft } from "./visit-fields";
import { VitalsView } from "./vitals-view";

export interface VisitDetailProps {
  space: Team;
  worker: string;
  visitId: string;
  onBack: () => void;
}

/** One visit with every field. A visit entered in error is shown read-only. */
export function VisitDetail({ space, worker, visitId, onBack }: VisitDetailProps) {
  const visits = useVisits(space);
  const visit = visits.find((v) => v.id === visitId);
  if (visit === undefined) {
    return (
      <section className="flex flex-col gap-3 px-4 py-4">
        <BackButton onClick={onBack} />
        <p className={errorBox}>This record no longer exists.</p>
      </section>
    );
  }
  return <VisitDetailBody key={visit.id} space={space} worker={worker} visit={visit} onBack={onBack} />;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm font-semibold text-slate-600">{label}</dt>
      <dd className="whitespace-pre-wrap text-base">{children}</dd>
    </div>
  );
}

const none = <span className="text-slate-500">Not recorded</span>;
const text = (s: string) => (s.trim() === "" ? none : s);

function VisitDetailBody({ space, worker, visit, onBack }: { space: Team; worker: string; visit: Visit; onBack: () => void }) {
  const patients = usePatients(space);
  const patient = patients.find((p) => p.id === visit.patientId);
  const wrong = visit.errorBy !== null;
  const [panel, setPanel] = useState<"edit" | "error" | "referral" | null>(null);

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="visit-title">
      <BackButton onClick={onBack} />
      <h1 id="visit-title" className={`text-2xl font-bold ${wrong ? "text-slate-500 line-through" : ""}`}>
        Visit on {formatDate(visit.visitDate)}
      </h1>
      <p className="text-base text-slate-800">
        {patient?.fullName ?? "Unknown patient"} · {PLACE_LABELS[visit.place]} · {REASON_LABELS[visit.reason]}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <RecordSyncBadge space={space} collection="visits" id={visit.id} />
        <span className="text-sm text-slate-700">Recorded by {visit.recordedBy}</span>
      </div>
      {wrong && (
        <p className="rounded-xl border-2 border-slate-400 bg-slate-100 p-3 font-semibold text-slate-800">
          Entered in error by {visit.errorBy}: {visit.errorReason}. This visit can no longer be changed.
        </p>
      )}

      <dl className={`${card} flex flex-col gap-2`}>
        <Field label="Complaint">{text(visit.complaint)}</Field>
        <Field label="Findings">{text(visit.findings)}</Field>
        <Field label="Vitals">
          <VitalsView vitals={visit} />
        </Field>
        <Field label="Diagnosis">{text(visit.diagnosis)}</Field>
        <Field label="Treatment and medicines given">{text(visit.treatment)}</Field>
        <Field label="Follow-up date">{visit.followUpOn !== null ? formatDate(visit.followUpOn) : none}</Field>
        {visit.referralId !== null && <Field label="Referral">This visit is the arrival for a referral.</Field>}
        {wrong && <Field label="Notes">{text(visit.notes)}</Field>}
      </dl>

      {!wrong && (
        <>
          <NotesEditor space={space} visit={visit} />
          <div className="grid grid-cols-1 gap-2">
            <button type="button" className={secondaryButton} onClick={() => setPanel("edit")}>
              <Pencil aria-hidden="true" size={20} />
              Correct details
            </button>
            <button type="button" className={secondaryButton} onClick={() => setPanel("referral")}>
              <Send aria-hidden="true" size={20} />
              Create referral
            </button>
            <button type="button" className={dangerButton} onClick={() => setPanel("error")}>
              <Ban aria-hidden="true" size={20} />
              Mark entered in error
            </button>
          </div>
          {panel === "edit" && <CorrectDetails space={space} visit={visit} onDone={() => setPanel(null)} />}
          {panel === "referral" && (
            <ReferralForm
              space={space}
              worker={worker}
              patientId={visit.patientId}
              fromVisitId={visit.id}
              onDone={() => setPanel(null)}
              onCancel={() => setPanel(null)}
            />
          )}
          {panel === "error" && <MarkInError space={space} worker={worker} visitId={visit.id} onCancel={() => setPanel(null)} />}
        </>
      )}
    </section>
  );
}

/**
 * Edits the notes. The text the box started from is sent as the base, so only
 * this person's change is applied on top of what other phones wrote. If another
 * phone changed the same words, the edit is refused and the typed text stays.
 */
function NotesEditor({ space, visit }: { space: Team; visit: Visit }) {
  const [typed, setTyped] = useState(visit.notes);
  const [base, setBase] = useState(visit.notes);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | undefined>(undefined);

  function save(event: FormEvent) {
    event.preventDefault();
    const result = editVisit(space, visit.id, { notes: typed }, base);
    if (!result.ok) {
      setMessage({ ok: false, text: result.error });
      return;
    }
    // The notes now include any changes that arrived from other phones.
    const current = space.collection("visits").get(visit.id)?.notes ?? typed;
    setTyped(current);
    setBase(current);
    setMessage({ ok: true, text: "Notes saved." });
  }

  return (
    <form onSubmit={save} aria-label="Edit notes" className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Notes</span>
        <textarea rows={4} value={typed} onChange={(e) => setTyped(e.target.value)} className={textArea} />
      </label>
      {message !== undefined && (
        <p {...(message.ok ? { "aria-live": "polite" as const } : { role: "alert" })} className={message.ok ? "font-semibold text-teal-800" : errorBox}>
          {message.text}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save notes
      </button>
    </form>
  );
}

function CorrectDetails({ space, visit, onDone }: { space: Team; visit: Visit; onDone: () => void }) {
  const [draft, setDraft] = useState<VisitDraft>(() => draftFromVisit(visit));
  const [error, setError] = useState<string | undefined>(undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const values = draftToValues(draft);
    if (!values.ok) {
      setError(values.error);
      return;
    }
    const result = editVisit(space, visit.id, {
      place: draft.place,
      visitDate: draft.visitDate,
      reason: values.reason,
      complaint: draft.complaint,
      findings: draft.findings,
      diagnosis: draft.diagnosis,
      treatment: draft.treatment,
      ...values.vitals,
      followUpOn: draft.followUpOn === "" ? null : draft.followUpOn,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="Correct visit details" className={`${card} flex flex-col gap-3`}>
      <VisitFields draft={draft} onChange={setDraft} />
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save corrections
      </button>
      <button type="button" className={secondaryButton} onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

function MarkInError({ space, worker, visitId, onCancel }: { space: Team; worker: string; visitId: string; onCancel: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = markVisitInError(space, visitId, reason, worker);
    if (!result.ok) setError(result.error);
  }

  return (
    <form onSubmit={submit} aria-label="Mark visit entered in error" className={`${card} flex flex-col gap-3`}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Why was this visit entered in error?</span>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={textInput} />
      </label>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={dangerButton}>
        <Ban aria-hidden="true" size={20} />
        Confirm entered in error
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
