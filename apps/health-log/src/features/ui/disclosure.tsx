import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A full-width row: the label on the left, a chevron on the right that turns over when open. */
export const disclosureRow =
  "flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border-2 border-teal-700 bg-white px-4 text-left text-base font-bold text-teal-800 active:bg-teal-50";

/** The toggle row on its own, for layouts that place the panel somewhere else. */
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

/** A show/hide section. The panel stays out of the page until it is opened. */
export function Disclosure({
  label,
  defaultOpen = false,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <div className="flex flex-col gap-2">
      <DisclosureToggle open={open} panelId={panelId} onToggle={() => setOpen((o) => !o)}>
        {label}
      </DisclosureToggle>
      <div id={panelId} hidden={!open}>
        {open && children}
      </div>
    </div>
  );
}
