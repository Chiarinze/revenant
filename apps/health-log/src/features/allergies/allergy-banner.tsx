import type { Allergy } from "../../hooks/useSpace";

/** The patient's active allergies at the top of a screen, or a plain "none recorded" line. */
export function AllergyBanner({ allergies }: { allergies: readonly Allergy[] }) {
  if (allergies.length === 0) {
    return (
      <p aria-label="Allergies" className="rounded-xl bg-slate-100 p-3 text-base font-semibold text-slate-800">
        No known allergies recorded
      </p>
    );
  }
  return (
    <div aria-label="Allergies" className="rounded-xl border-2 border-red-400 bg-red-50 p-3">
      <p className="font-bold text-red-900">Allergies</p>
      <ul className="mt-1 text-base text-red-900">
        {allergies.map((a) => (
          <li key={a.id}>
            <span className="font-bold">{a.substance}</span>
            {a.reaction !== null && ` · ${a.reaction}`}
            {a.severity !== "unknown" && ` · ${a.severity}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
