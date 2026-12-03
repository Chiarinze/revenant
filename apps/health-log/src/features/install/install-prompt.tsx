import { useEffect, useId, useState } from "react";
import { usePersisted } from "../../hooks/useSpace";
import type { Team } from "../../space/open-team";
import { DisclosureToggle } from "../ui/disclosure";
import { dismissNotice, isNoticeDismissed } from "./dismiss-store";
import { needsIosInstallHint } from "./ios";

/** The browser's install event. It is not in TypeScript's DOM types yet. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Keeps the browser's install offer until the worker taps the button. */
export function useInstallPrompt(): { canInstall: boolean; install: () => Promise<void> } {
  const [offer, setOffer] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onOffer = (event: Event) => {
      // Stop the browser's own banner so the app's button is the one place to install.
      event.preventDefault();
      setOffer(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setOffer(null);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (offer === null) return;
    await offer.prompt();
    await offer.userChoice;
    // The browser allows each offer to be used once.
    setOffer(null);
  }

  return { canInstall: offer !== null, install };
}

export interface InstallPromptViewProps {
  /** `true` once the browser granted durable storage. */
  persisted: boolean;
  /** The browser offers to install the app. */
  canInstall: boolean;
  onInstall: () => void;
  onDismiss: () => void;
  /** On iOS outside the home screen: show the manual steps, never an Install button. */
  iosHint?: boolean;
}

const STORAGE_WARNING =
  "Storage may be cleared by this device. Installing this app keeps your data safer on this device.";
const IOS_STEPS = "Install: tap Share, then Add to Home Screen";
const INSTALL_HINT = "Install this app to open it from your home screen.";

/**
 * One compact line under the status bar. It covers both the storage warning
 * and the install offer. The full text opens on tap. The Install button only
 * appears when the browser offers install.
 */
export function InstallPromptView({
  persisted,
  canInstall,
  onInstall,
  onDismiss,
  iosHint = false,
}: InstallPromptViewProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (persisted && !canInstall && !iosHint) return null;

  const summary = iosHint
    ? IOS_STEPS
    : persisted
      ? "Install for quick access"
      : "Storage not protected";
  const details = persisted ? INSTALL_HINT : STORAGE_WARNING;

  return (
    <aside
      aria-label="Storage and install"
      className="border-b border-amber-200 bg-amber-50 px-3"
    >
      <div className="flex items-center gap-1">
        <DisclosureToggle
          open={open}
          panelId={panelId}
          onToggle={() => setOpen((o) => !o)}
          className="flex min-h-12 flex-1 items-center justify-between gap-2 text-left text-sm font-semibold text-amber-900"
        >
          {summary}
        </DisclosureToggle>
        {canInstall && !iosHint && (
          <button
            type="button"
            onClick={onInstall}
            className="min-h-12 rounded-lg bg-sky-700 px-3 text-sm font-bold text-white active:bg-sky-800"
          >
            Install
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="min-h-12 min-w-12 text-xl font-bold text-amber-900"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div id={panelId} hidden={!open}>
        {open && <p className="pb-2 text-sm text-amber-900">{details}</p>}
      </div>
    </aside>
  );
}

/** The storage and install line for an open team. Reads `space.persisted` from core. */
export function InstallPrompt({ space }: { space: Team }) {
  const persisted = usePersisted(space);
  const { canInstall, install } = useInstallPrompt();
  const [dismissed, setDismissed] = useState(() => isNoticeDismissed());
  const [iosHint] = useState(() => needsIosInstallHint());

  if (dismissed) return null;
  return (
    <InstallPromptView
      iosHint={iosHint}
      persisted={persisted}
      canInstall={canInstall}
      onInstall={() => void install()}
      onDismiss={() => {
        dismissNotice();
        setDismissed(true);
      }}
    />
  );
}
