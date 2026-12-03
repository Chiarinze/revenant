import { useMemo, useState, type FormEvent } from "react";
import { useAllergies, usePatients, useReferrals, useVisits, type Patient } from "../../hooks/useSpace";
import { formatDate } from "../../lib/format-date";
import { today } from "../../lib/today";
import type { Team } from "../../space/open-team";
import { activeAllergies } from "../allergies/actions";
import { AllergyBanner } from "../allergies/allergy-banner";
import { AllergyAddForm, AllergyList } from "../allergies/allergy-list";
import { ReferralForm } from "../referrals/referral-form";
import { StatusChip } from "../referrals/referrals-screen";
import { referralStatus } from "../referrals/status";
import { RecordSyncBadge } from "../status/sync-badge";
import { Timeline } from "../timeline/timeline";
import { card, errorBox, primaryButton, secondaryButton, textInput } from "../ui/styles";
import { editPatient, type Sex } from "./actions";
import { formatAge } from "./age";
import { findPossibleDuplicates } from "./match";

export interface PatientScreenProps {
  space: Team;
  worker: string;
  patientId: string;
  onBack: () => void;
  onRecordVisit: () => void;
  onOpenVisit: (visitId: string) => void;
}

type Panel = "allergy" | "referral" | "edit" | null;

/** One patient: allergies first, then open referrals, then the visit timeline. */
export function PatientScreen({ space, worker, patientId, onBack, onRecordVisit, onOpenVisit }: PatientScreenProps) {
  const patients = usePatients(space);
  const referrals = useReferrals(space);
  const visits = useVisits(space);
  const allergies = useAllergies(space);
  const [panel, setPanel] = useState<Panel>(null);
  const [managing, setManaging] = useState(false);
  const active = useMemo(() => activeAllergies(allergies, patientId), [allergies, patientId]);
  const patient = patients.find((p) => p.id === patientId);
  const duplicate = useMemo(() => findPossibleDuplicates(patients).has(patientId), [patients, patientId]);
  const waiting = useMemo(
    () =>
      referrals
        .filter((r) => r.patientId === patientId)
        .map((r) => ({ r, status: referralStatus(r, visits) }))
        .filter((x) => x.status === "open" || x.status === "acknowledged"),
    [referrals, visits, patientId],
  );

  if (patient === undefined) {
    return (
      <section className="flex flex-col gap-3 px-4 py-4">
        <button type="button" className={secondaryButton} onClick={onBack}>
          Back
        </button>
        <p className={errorBox}>This record no longer exists.</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="patient-title">
      <button type="button" className={`${secondaryButton} self-start`} onClick={onBack}>
        Back
      </button>
      <h1 id="patient-title" className="text-2xl font-bold">
        {patient.fullName}
      </h1>
      <div className="flex flex-wrap items-center gap-2 text-base text-slate-800">
        <span>{patient.village}</span>
        <span>· {formatAge(patient, today())}</span>
        <span>· {patient.sex === "unrecorded" ? "sex not recorded" : patient.sex}</span>
        {patient.phone !== null && <span>· {patient.phone}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <RecordSyncBadge space={space} collection="patients" id={patient.id} />
        {duplicate && (
          <span className="inline-flex min-h-6 items-center rounded-full bg-amber-100 px-2 text-xs font-semibold text-amber-900">
            possible duplicate
          </span>
        )}
      </div>

      <AllergyBanner allergies={active} />
      <button
        type="button"
        aria-expanded={managing}
        className={`${secondaryButton} self-start`}
        onClick={() => setManaging((m) => !m)}
      >
        Manage allergies
      </button>
      {managing && <AllergyList space={space} worker={worker} patientId={patientId} />}

      <div className="grid grid-cols-1 gap-2">
        <button type="button" className={primaryButton} onClick={onRecordVisit}>
          Record visit
        </button>
        <button type="button" className={secondaryButton} onClick={() => setPanel("allergy")}>
          Add allergy
        </button>
        <button type="button" className={secondaryButton} onClick={() => setPanel("referral")}>
          Refer to facility
        </button>
        <button type="button" className={secondaryButton} onClick={() => setPanel("edit")}>
          Edit details
        </button>
      </div>

      {panel === "allergy" && (
        <AllergyAddForm space={space} worker={worker} patientId={patientId} onDone={() => setPanel(null)} onCancel={() => setPanel(null)} />
      )}
      {panel === "referral" && (
        <ReferralForm space={space} worker={worker} patientId={patientId} onDone={() => setPanel(null)} onCancel={() => setPanel(null)} />
      )}
      {panel === "edit" && <EditDetails space={space} patient={patient} onDone={() => setPanel(null)} />}

      {waiting.length > 0 && (
        <section aria-label="Open referrals" className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">Open referrals</h2>
          {waiting.map(({ r, status }) => (
            <div key={r.id} className={`${card} flex flex-col gap-1`}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={status} />
                <span className="text-sm font-semibold">{r.urgency === "urgent" ? "Urgent" : "Routine"}</span>
                <RecordSyncBadge space={space} collection="referrals" id={r.id} />
              </div>
              <p className="text-base">{r.reason}</p>
              <p className="text-sm text-slate-700">Referred {formatDate(r.referredOn)}</p>
            </div>
          ))}
        </section>
      )}

      <h2 className="text-xl font-bold">Visits</h2>
      <Timeline space={space} patientId={patientId} onOpenVisit={onOpenVisit} />
    </section>
  );
}

function EditDetails({ space, patient, onDone }: { space: Team; patient: Patient; onDone: () => void }) {
  const [fullName, setFullName] = useState(patient.fullName);
  const [village, setVillage] = useState(patient.village);
  const [sex, setSex] = useState<Sex>(patient.sex);
  const [phone, setPhone] = useState(patient.phone ?? "");
  const [birthDate, setBirthDate] = useState(patient.birthDate ?? "");
  const [age, setAge] = useState(
    patient.ageEstimated && patient.birthYear !== null ? String(Number(today().slice(0, 4)) - patient.birthYear) : "",
  );
  const [error, setError] = useState<string | undefined>(undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (age.trim() !== "" && !/^\d{1,3}$/.test(age.trim())) {
      setError("The age must be a whole number from 0 to 120.");
      return;
    }
    const result = editPatient(space, patient.id, {
      fullName,
      village,
      sex,
      phone,
      ...(birthDate !== "" ? { birthDate } : age.trim() !== "" ? { ageYears: Number(age.trim()) } : {}),
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="Edit patient details" className={`${card} flex flex-col gap-3`}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Full name</span>
        <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Village or address</span>
        <input type="text" value={village} onChange={(e) => setVillage(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Sex</span>
        <select value={sex} onChange={(e) => setSex(e.target.value as Sex)} className={textInput}>
          <option value="unrecorded">Not recorded</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Date of birth</span>
        <input type="date" value={birthDate} max={today()} onChange={(e) => setBirthDate(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Or estimated age in years</span>
        <input type="text" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Phone (optional)</span>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={textInput} />
      </label>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        Save details
      </button>
      <button type="button" className={secondaryButton} onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}
