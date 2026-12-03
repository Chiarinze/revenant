import type { Visit } from "../../hooks/useSpace";
import { textArea, textInput } from "../ui/styles";
import type { Place, VisitReason } from "./actions";
import { abnormalVitals, type Vitals } from "./vitals";
import { EMPTY_VITALS_TEXT, parseVitalsText, vitalsToText, type VitalsText } from "./vitals-input";

export const REASON_LABELS: Record<VisitReason, string> = {
  antenatal: "Antenatal",
  "child-health": "Child health",
  "fever-malaria": "Fever or malaria",
  chronic: "Chronic illness",
  injury: "Injury",
  other: "Other",
};

export const PLACE_LABELS: Record<Place, string> = { home: "Home visit", facility: "Facility visit" };

/** What the person has typed so far for a visit. Everything is text until it is saved. */
export interface VisitDraft {
  place: Place;
  visitDate: string;
  /** Empty until a reason is chosen. A new visit cannot be saved without one. */
  reason: VisitReason | "";
  complaint: string;
  findings: string;
  diagnosis: string;
  treatment: string;
  followUpOn: string;
  vitals: VitalsText;
}

/** A blank draft for a new visit. `day` is today's local date from `lib/today.ts`. */
export function newDraft(day: string): VisitDraft {
  return {
    place: "home",
    visitDate: day,
    reason: "",
    complaint: "",
    findings: "",
    diagnosis: "",
    treatment: "",
    followUpOn: "",
    vitals: { ...EMPTY_VITALS_TEXT },
  };
}

/** A draft holding a stored visit's values, for correcting it. */
export function draftFromVisit(v: Visit): VisitDraft {
  return {
    place: v.place,
    visitDate: v.visitDate,
    reason: v.reason,
    complaint: v.complaint,
    findings: v.findings,
    diagnosis: v.diagnosis,
    treatment: v.treatment,
    followUpOn: v.followUpOn ?? "",
    vitals: vitalsToText(v),
  };
}

const VITAL_FIELDS: { key: keyof Vitals; label: string; mode: "decimal" | "numeric" }[] = [
  { key: "temperatureTenthsC", label: "Temperature (°C)", mode: "decimal" },
  { key: "systolic", label: "Systolic blood pressure (mmHg)", mode: "numeric" },
  { key: "diastolic", label: "Diastolic blood pressure (mmHg)", mode: "numeric" },
  { key: "pulse", label: "Pulse (beats per minute)", mode: "numeric" },
  { key: "weightTenthsKg", label: "Weight (kg)", mode: "decimal" },
];

export interface VisitFieldsProps {
  draft: VisitDraft;
  onChange: (draft: VisitDraft) => void;
}

/** The visit's fields, with inline range errors and highlights for high readings. */
export function VisitFields({ draft, onChange }: VisitFieldsProps) {
  const set = <K extends keyof VisitDraft>(key: K, value: VisitDraft[K]) => onChange({ ...draft, [key]: value });
  const { vitals, errors } = parseVitalsText(draft.vitals);
  const flagged = abnormalVitals(vitals);

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Where the visit took place" className="grid grid-cols-2 gap-2">
        {(["home", "facility"] as const).map((place) => (
          <button
            key={place}
            type="button"
            aria-pressed={draft.place === place}
            onClick={() => set("place", place)}
            className={`min-h-16 rounded-xl border-2 text-lg font-bold ${
              draft.place === place ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-800"
            }`}
          >
            {PLACE_LABELS[place]}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">Visit date</span>
        <input type="date" value={draft.visitDate} onChange={(e) => set("visitDate", e.target.value)} className={textInput} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Reason for the visit</span>
        <select value={draft.reason} onChange={(e) => set("reason", e.target.value as VisitReason | "")} className={textInput}>
          <option value="">Choose a reason</option>
          {(Object.keys(REASON_LABELS) as VisitReason[]).map((r) => (
            <option key={r} value={r}>
              {REASON_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Complaint</span>
        <textarea rows={2} value={draft.complaint} onChange={(e) => set("complaint", e.target.value)} className={textArea} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Findings</span>
        <textarea rows={2} value={draft.findings} onChange={(e) => set("findings", e.target.value)} className={textArea} />
      </label>

      <fieldset className="flex flex-col gap-3">
        <legend className="font-bold">Vitals</legend>
        {VITAL_FIELDS.map(({ key, label, mode }) => {
          const error = errors[key];
          const high = flagged.has(key);
          return (
            <div key={key} className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">{label}</span>
                <input
                  type="text"
                  inputMode={mode}
                  autoComplete="off"
                  value={draft.vitals[key]}
                  aria-invalid={error !== undefined}
                  onChange={(e) => set("vitals", { ...draft.vitals, [key]: e.target.value })}
                  className={`${textInput} ${error !== undefined ? "border-red-600" : high ? "border-red-400 bg-red-50" : ""}`}
                />
              </label>
              {error !== undefined && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {error}
                </p>
              )}
              {error === undefined && high && <p className="text-sm font-bold text-red-800">High reading</p>}
            </div>
          );
        })}
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">Diagnosis</span>
        <textarea rows={2} value={draft.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} className={textArea} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Treatment and medicines given</span>
        <textarea rows={2} value={draft.treatment} onChange={(e) => set("treatment", e.target.value)} className={textArea} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Follow-up date (optional)</span>
        <input type="date" value={draft.followUpOn} onChange={(e) => set("followUpOn", e.target.value)} className={textInput} />
      </label>
    </div>
  );
}

/** The draft's values as the numbers and text the actions take, or the first error to show. */
export function draftToValues(draft: VisitDraft):
  | { ok: true; vitals: Vitals; reason: VisitReason }
  | { ok: false; error: string } {
  if (draft.reason === "") return { ok: false, error: "Choose a reason for the visit." };
  const { vitals, errors } = parseVitalsText(draft.vitals);
  const first = Object.values(errors)[0];
  if (first !== undefined) return { ok: false, error: first };
  return { ok: true, vitals, reason: draft.reason };
}
