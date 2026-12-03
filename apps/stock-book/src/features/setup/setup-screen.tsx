import { useState, type FormEvent } from "react";
import { LogIn, Plus } from "lucide-react";
import { parseJoinLink, type ParsedJoinLink } from "../../space/join-link";

export type OkJoinLink = Extract<ParsedJoinLink, { ok: true }>;

export interface SetupScreenProps {
  onStart: () => Promise<void>;
  onJoin: (link: OkJoinLink) => Promise<void>;
  /** Why an earlier attempt failed, for example a bad link opened on launch. */
  error?: string | undefined;
}

const primary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 text-lg font-bold text-white active:bg-green-800 disabled:opacity-60";
const secondary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-green-700 bg-white px-4 text-lg font-bold text-green-800 active:bg-green-50 disabled:opacity-60";

/** First screen when this device has no shop: start a new one or join one. */
export function SetupScreen({ onStart, onJoin, error }: SetupScreenProps) {
  const [joining, setJoining] = useState(error !== undefined);
  const [text, setText] = useState("");
  const [localError, setLocalError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const message = localError ?? error;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch {
      setLocalError("Could not open the shop on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function start() {
    setLocalError(undefined);
    void run(onStart);
  }

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    const link = parseJoinLink(text);
    if (!link.ok) {
      setLocalError(link.reason);
      return;
    }
    setLocalError(undefined);
    void run(() => onJoin(link));
  }

  return (
    <section className="flex flex-col gap-4 px-4 py-6" aria-labelledby="setup-title">
      <h1 id="setup-title" className="text-2xl font-bold">
        Stock Book
      </h1>
      <p className="text-base text-slate-700">
        A stock and sales book for a shop where several sales attendants record sales on their
        own devices. It works without internet and shares between devices when the network
        returns.
      </p>

      {message !== undefined && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
          <p className="font-semibold text-red-900">{message}</p>
          <p className="mt-1 text-sm text-red-900">
            You can start a new shop, or try joining again.
          </p>
        </div>
      )}

      <button type="button" className={primary} onClick={start} disabled={busy}>
        <Plus aria-hidden="true" size={22} />
        Start a new shop
      </button>

      {joining ? (
        <form onSubmit={submitJoin} className="flex flex-col gap-3">
          <label htmlFor="join-link" className="font-semibold">
            Paste the join link
          </label>
          <input
            id="join-link"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base"
          />
          <button type="submit" className={secondary} disabled={busy}>
            <LogIn aria-hidden="true" size={22} />
            Join this shop
          </button>
        </form>
      ) : (
        <button type="button" className={secondary} onClick={() => setJoining(true)}>
          <LogIn aria-hidden="true" size={22} />
          Join a shop
        </button>
      )}

      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Demo only. Anyone with a shop&apos;s join link can see its data. Do not store private
        information here.
      </p>
    </section>
  );
}
