import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A full-width row: the label on the left, a chevron on the right that turns over when open. */
export const disclosureRow =
  "flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border-2 border-green-700 bg-white px-4 text-left text-base font-bold text-green-800 active:bg-green-50";
export function DisclosureToggle({
  open,
  panelId,
  onToggle,
  className = disclosureRow,
  children,
}: {
  open: boolean;
  /** The id of the panel this row shows and hides. */
  panelId: string;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-expanded={open} aria-controls={panelId} className={className} onClick={onToggle}>
      <span>{children}</span>
      <ChevronDown
        aria-hidden="true"
        size={20}
        className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
      />
    </button>
  );
}
