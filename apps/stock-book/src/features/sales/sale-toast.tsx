import { useEffect } from "react";

/** How long the "Sold" toast stays, in milliseconds. */
export const SOLD_TOAST_MS = 6000;
/** How long a plain message stays, in milliseconds. */
export const NOTE_TOAST_MS = 3000;

export interface ToastMessage {
  /** A new `id` restarts the timer. */
  id: number;
  text: string;
  /** Set on a sale. The toast then shows Undo for this sale. */
  saleId?: string;
}

export interface SaleToastProps {
  toast: ToastMessage;
  onUndo: (saleId: string) => void;
  onDismiss: () => void;
  /**
   * "screen" (the default) fixes the toast to the top of the window, under the
   * status bar. "column" leaves placement to the parent, which centres it on
   * the main content column on wide screens.
   */
  placement?: "screen" | "column";
}

const toastLook =
  "flex items-center justify-between gap-2 rounded-xl bg-slate-900 py-1 pl-4 pr-1 text-white shadow-lg";

const PLACEMENT = {
  screen: `fixed left-1/2 top-16 z-50 w-[calc(100%-1rem)] max-w-md -translate-x-1/2 ${toastLook}`,
  column: `w-full ${toastLook}`,
} as const;

/**
 * A short message at the top of the screen, under the status bar. After a
 * sale it offers Undo for six seconds.
 */
export function SaleToast({ toast, onUndo, onDismiss, placement = "screen" }: SaleToastProps) {
  const { id, saleId } = toast;
  useEffect(() => {
    const timer = setTimeout(onDismiss, saleId === undefined ? NOTE_TOAST_MS : SOLD_TOAST_MS);
    return () => clearTimeout(timer);
  }, [id, saleId, onDismiss]);

  return (
    <div aria-live="polite" className={PLACEMENT[placement]}>
      <span className="text-base font-semibold">{toast.text}</span>
      {saleId !== undefined && (
        <button
          type="button"
          onClick={() => onUndo(saleId)}
          className="min-h-12 rounded-lg px-4 text-base font-bold text-amber-300 underline active:bg-slate-700"
        >
          Undo
        </button>
      )}
    </div>
  );
}
