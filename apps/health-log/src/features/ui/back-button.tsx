import { ArrowLeft } from "lucide-react";

/** An arrow-only Back button. The accessible name is "Back". The tap target is 48 px square. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={onClick}
      className="inline-flex min-h-12 min-w-12 items-center justify-center self-start rounded-xl border-2 border-teal-700 bg-white text-teal-800 active:bg-teal-50"
    >
      <ArrowLeft aria-hidden="true" size={24} />
    </button>
  );
}
