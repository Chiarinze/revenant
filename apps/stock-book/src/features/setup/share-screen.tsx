import { useState } from "react";
import { Copy } from "lucide-react";
import { buildJoinLink } from "../../space/join-link";
import { QrCode } from "./qr-code";

export interface ShareScreenProps {
  spaceId: string;
  /** Where the app is served, for example `https://stock.example`. Defaults to this page's origin. */
  origin?: string;
}

/** Shows the join link so another phone can join this shop. */
export function ShareScreen({ spaceId, origin = window.location.origin }: ShareScreenProps) {
  const link = buildJoinLink(origin, spaceId);
  const [copyNote, setCopyNote] = useState<string | undefined>(undefined);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyNote("Link copied.");
    } catch {
      setCopyNote("Could not copy. Touch the link, select it and copy it.");
    }
  }

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="share-title">
      <h1 id="share-title" className="text-2xl font-bold">
        Add another device
      </h1>
      <p className="text-base text-slate-700">
        Open this link on the other device to join this shop. Both devices then share the same
        stock and sales.
      </p>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Join link</span>
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base"
        />
      </label>

      <div className="flex flex-col gap-1">
        <QrCode text={link} label="QR code that joins this shop" />
        <p className="text-center text-sm text-slate-700">
          On the other device, open the camera and point it at this code.
        </p>
      </div>

      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 text-lg font-bold text-white active:bg-green-800"
      >
        <Copy aria-hidden="true" size={22} />
        Copy link
      </button>
      <p aria-live="polite" className="min-h-6 font-semibold text-green-800">
        {copyNote}
      </p>

      <p className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-base font-semibold text-amber-900">
        This is a demo. Anyone who has this link can see everything in this shop. Share it only
        with people you trust.
      </p>
    </section>
  );
}
