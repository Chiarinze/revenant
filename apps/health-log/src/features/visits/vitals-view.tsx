import { abnormalVitals, formatTenths, type Vitals } from "./vitals";

const ITEMS: { key: keyof Vitals; label: string; unit: string; tenths: boolean }[] = [
  { key: "temperatureTenthsC", label: "Temperature", unit: "°C", tenths: true },
  { key: "systolic", label: "Systolic", unit: "mmHg", tenths: false },
  { key: "diastolic", label: "Diastolic", unit: "mmHg", tenths: false },
  { key: "pulse", label: "Pulse", unit: "bpm", tenths: false },
  { key: "weightTenthsKg", label: "Weight", unit: "kg", tenths: true },
];

/** The readings that were taken. High readings are bold and red and say "high", so colour is not the only signal. */
export function VitalsView({ vitals }: { vitals: Vitals }) {
  const flagged = abnormalVitals(vitals);
  const taken = ITEMS.filter((i) => vitals[i.key] !== null);
  if (taken.length === 0) return <p className="text-sm text-slate-600">No vitals recorded.</p>;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-base">
      {taken.map((item) => {
        const n = vitals[item.key] as number;
        const high = flagged.has(item.key);
        return (
          <li
            key={item.key}
            data-abnormal={high ? "true" : undefined}
            className={high ? "font-bold text-red-800" : "text-slate-800"}
          >
            {item.label} {item.tenths ? formatTenths(n) : n} {item.unit}
            {high ? " (high)" : ""}
          </li>
        );
      })}
    </ul>
  );
}
