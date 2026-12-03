import type { SyncStatus } from "@revenant/core";
import { usePendingCount, useSyncStatus } from "../../hooks/useSpace";
import type { Shop } from "../../space/open-shop";

const LOOK: Record<SyncStatus, { word: string; dot: string }> = {
  offline: { word: "Offline", dot: "bg-slate-500" },
  connecting: { word: "Connecting", dot: "bg-amber-500" },
  syncing: { word: "Syncing", dot: "bg-sky-500" },
  synced: { word: "Synced", dot: "bg-green-600" },
};

const barClass = "sticky top-0 z-20 border-b border-slate-200 bg-white px-4 py-2";

export interface StatusBarProps {
  status: SyncStatus;
  /** Records with changes the server has not confirmed. */
  pending: number;
  /** "bar" is the strip across the top. "sidebar" sits at the bottom of the sidebar. */
  variant?: "bar" | "sidebar";
}

/**
 * Shows the shop's sync state. It appears on every screen of an open shop,
 * and the word is always shown with the coloured dot so colour is never the
 * only signal.
 */
export function StatusBar({ status, pending, variant = "bar" }: StatusBarProps) {
  const look = LOOK[status];
  if (variant === "sidebar") {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-1">
        <span className="flex items-center gap-2 text-base font-bold text-slate-900">
          <span aria-hidden="true" className={`h-3 w-3 rounded-full ${look.dot}`} />
          {look.word}
        </span>
        <span
          className={`text-sm ${pending > 0 ? "font-semibold text-amber-800" : "text-slate-600"}`}
        >
          {pending > 0 ? `${pending} waiting to sync` : "Nothing waiting to sync"}
        </span>
      </div>
    );
  }
  return (
    <header role="status" aria-live="polite" className={barClass}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-base font-bold text-slate-900">
          <span aria-hidden="true" className={`h-3 w-3 rounded-full ${look.dot}`} />
          {look.word}
        </span>
        <span
          className={`text-sm ${pending > 0 ? "font-semibold text-amber-800" : "text-slate-600"}`}
        >
          {pending > 0 ? `${pending} waiting to sync` : "Nothing waiting to sync"}
        </span>
      </div>
    </header>
  );
}

/** The status bar for an open shop. It updates as the shop changes. */
export function ShopStatusBar({ space, variant }: { space: Shop; variant?: "bar" | "sidebar" }) {
  const status = useSyncStatus(space);
  const pending = usePendingCount(space);
  return variant === undefined ? (
    <StatusBar status={status} pending={pending} />
  ) : (
    <StatusBar status={status} pending={pending} variant={variant} />
  );
}

/**
 * The bar for screens with no shop open. There is nothing to sync yet, so it
 * shows no sync status, only the plain message.
 */
export function NoShopBar({ message }: { message: string }) {
  return (
    <header className={barClass}>
      <p className="flex min-h-8 items-center text-base font-semibold text-slate-700">{message}</p>
    </header>
  );
}
