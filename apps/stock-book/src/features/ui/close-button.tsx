import { X } from "lucide-react";

/** An X-only Close button. The accessible name is "Close". The tap target is 48 px square. */
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-slate-800 active:bg-slate-100"
    >
      <X aria-hidden="true" size={24} />
    </button>
  );
}
