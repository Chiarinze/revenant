import { useMemo, useState, type FormEvent } from "react";
import { Check, UserPlus } from "lucide-react";
import { useAllergies, usePatients, useReferrals, useVisits, type Patient } from "../../hooks/useSpace";
import { today } from "../../lib/today";
import type { Team } from "../../space/open-team";
import { activeAllergies } from "../allergies/actions";
import { referralStatus } from "../referrals/status";
import { RecordSyncBadge } from "../status/sync-badge";
import { card, errorBox, primaryButton, secondaryButton, textInput } from "../ui/styles";
import { registerPatient, type Sex } from "./actions";
import { formatAge } from "./age";
import { findPossibleDuplicates, patientMatchKey, searchPatients } from "./match";

export const DUPLICATE_WARNING = "A patient with this name and village already exists";

export interface PatientsScreenProps {
  space: Team;
  /** This phone's worker name. */
  worker: string;
  onOpenPatient: (id: string) => void;
}

/** Patients, newest registration last, in name order. IDs break ties with plain `<`. */
function byName(a: Patient, b: Patient): number {
  const x = a.fullName.toLowerCase();
  const y = b.fullName.toLowerCase();
  if (x !== y) return x < y ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The search box doubles as "register new patient". */
export function PatientsScreen({ space, worker, onOpenPatient }: PatientsScreenProps) {
  const patients = usePatients(space);
  const allergies = useAllergies(space);
  const [query, setQuery] = useState("");
  const [registering, setRegistering] = useState(false);
  const referrals = useReferrals(space);
  const visits = useVisits(space);
  const duplicates = useMemo(() => findPossibleDuplicates(patients), [patients]);
  // Patients with an open or acknowledged referral. `true` when any of them is urgent.
  const referred = useMemo(() => {
    const byPatient = new Map<string, boolean>();
    for (const r of referrals) {
      const status = referralStatus(r, visits);
      if (status !== "open" && status !== "acknowledged") continue;
      byPatient.set(r.patientId, (byPatient.get(r.patientId) ?? false) || r.urgency === "urgent");
    }
    return byPatient;
  }, [referrals, visits]);
  const shown = useMemo(() => searchPatients(patients, query).sort(byName), [patients, query]);
  const day = today();

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="patients-title">
      <h1 id="patients-title" className="text-2xl font-bold">
        Patients
      </h1>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Search or register a patient</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or village"
          autoComplete="off"
          className={textInput}
        />
      </label>
      {!registering && (
        <button type="button" className={primaryButton} onClick={() => setRegistering(true)}>
          <UserPlus aria-hidden="true" size={22} />
          Register new patient{query.trim() !== "" ? ` "${query.trim()}"` : ""}
        </button>
      )}
      {registering && (
        <RegisterForm
          key="register"
          space={space}
          worker={worker}
          initialName={query.trim()}
          onOpenPatient={onOpenPatient}
          onDone={(id) => {
            setRegistering(false);
            setQuery("");
            onOpenPatient(id);
          }}
          onCancel={() => setRegistering(false)}
        />
      )}
      {patients.length === 0 ? (
        <p className="text-slate-700">No patients yet. Register the first one above.</p>
      ) : shown.length === 0 ? (
        <p className="text-slate-700">No patient matches this search.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {shown.map((p) => {
            const hasAllergy = activeAllergies(allergies, p.id).length > 0;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onOpenPatient(p.id)}
                  className={`${card} flex min-h-16 w-full flex-col gap-1 text-left`}
                >
                  <span className="text-lg font-bold">{p.fullName}</span>
                  <span className="text-sm text-slate-700">
                    {p.village} · {formatAge(p, day)}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {hasAllergy && (
                      <span className="inline-flex min-h-6 items-center rounded-full bg-red-100 px-2 text-xs font-semibold text-red-900">
                        Allergy
                      </span>
                    )}
                    {referred.has(p.id) && (
                      <span
                        data-urgent={referred.get(p.id) === true ? "true" : undefined}
                        className={`inline-flex min-h-6 items-center rounded-full px-2 text-xs font-bold ${
                          referred.get(p.id) === true ? "bg-red-100 text-red-900" : "bg-sky-100 text-sky-900"
                        }`}
                      >
                        Referred
                      </span>
                    )}
                    {duplicates.has(p.id) && (
                      <span className="inline-flex min-h-6 items-center rounded-full bg-amber-100 px-2 text-xs font-semibold text-amber-900">
                        possible duplicate
                      </span>
                    )}
                    <RecordSyncBadge space={space} collection="patients" id={p.id} />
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

interface RegisterFormProps {
  space: Team;
  worker: string;
  initialName: string;
  onOpenPatient: (id: string) => void;
  onDone: (id: string) => void;
  onCancel: () => void;
}

function RegisterForm({ space, worker, initialName, onOpenPatient, onDone, onCancel }: RegisterFormProps) {
  const patients = usePatients(space);
  const [fullName, setFullName] = useState(initialName);
  const [village, setVillage] = useState("");
  const [sex, setSex] = useState<Sex>("unrecorded");
  const [birthDate, setBirthDate] = useState("");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  const existing = useMemo(() => {
    if (fullName.trim() === "" || village.trim() === "") return undefined;
    const key = patientMatchKey(fullName, village);
    return patients.find((p) => patientMatchKey(p.fullName, p.village) === key);
  }, [patients, fullName, village]);

  function submit(event: FormEvent) {
    event.preventDefault();
    let ageYears: number | null = null;
    if (age.trim() !== "") {
      if (!/^\d{1,3}$/.test(age.trim())) {
        setError("The age must be a whole number from 0 to 120.");
        return;
      }
      ageYears = Number(age.trim());
    }
    const result = registerPatient(space, {
      fullName,
      village,
      sex,
      birthDate: birthDate === "" ? null : birthDate,
      ageYears,
      phone,
      worker,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.value);
  }

  return (
    <form onSubmit={submit} className={`${card} flex flex-col gap-3`} aria-label="Register a patient">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Full name</span>
        <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Village or address</span>
        <input type="text" value={village} onChange={(e) => setVillage(e.target.value)} autoComplete="off" className={textInput} />
      </label>
      {existing !== undefined && (
        <div aria-live="polite" className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3">
          <p className="font-semibold text-amber-900">{DUPLICATE_WARNING}</p>
          <button type="button" className={`${secondaryButton} mt-2`} onClick={() => onOpenPatient(existing.id)}>
            Open {existing.fullName}
          </button>
        </div>
      )}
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
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" className={textInput} />
      </label>
      {error !== undefined && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <button type="submit" className={primaryButton}>
        <Check aria-hidden="true" size={22} />
        Save patient
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
