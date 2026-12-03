import { useState, type FormEvent } from "react";
import { LogIn, Plus } from "lucide-react";
import type { Result } from "../../lib/result";
import { parseJoinLink, type ParsedJoinLink } from "../../space/join-link";
import { currentWorkerName } from "../../space/open-team";

export type OkJoinLink = Extract<ParsedJoinLink, { ok: true }>;

export interface SetupScreenProps {
  /** Starts a new team. Resolves with an error message when the names are not accepted. */
  onStart: (teamName: string, workerName: string) => Promise<Result<unknown>>;
  /** Joins the team in a link that has already been checked. */
  onJoin: (link: OkJoinLink, workerName: string) => Promise<Result<unknown>>;
  /** Why an earlier attempt failed, for example a bad link opened on launch. */
  error?: string | undefined;
  /** A link or team code from the launch address, filled into the join box. */
  joinText?: string | undefined;
}

export const DEMO_NOTICE = "Demo only: do not enter real patient information.";

const primary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-lg font-bold text-white active:bg-teal-800 disabled:opacity-60";
const secondary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-4 text-lg font-bold text-teal-800 active:bg-teal-50 disabled:opacity-60";
const input = "w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base";

/** First screen when this device has no team: start a new team or join one. */
export function SetupScreen({ onStart, onJoin, error, joinText }: SetupScreenProps) {
  const [mode, setMode] = useState<"start" | "join" | null>(
    joinText !== undefined || error !== undefined ? "join" : null,
  );
  const [teamName, setTeamName] = useState("");
  const [workerName, setWorkerName] = useState(() => currentWorkerName());
  const [link, setLink] = useState(joinText ?? "");
  const [localError, setLocalError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const message = localError ?? error;

  async function run(action: () => Promise<Result<unknown>>) {
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) setLocalError(result.error);
    } catch {
      setLocalError("Could not open the team on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submitStart(event: FormEvent) {
    event.preventDefault();
    setLocalError(undefined);
    void run(() => onStart(teamName, workerName));
  }

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    const parsed = parseJoinLink(link);
    if (!parsed.ok) {
      setLocalError(parsed.reason);
      return;
    }
    setLocalError(undefined);
    void run(() => onJoin(parsed, workerName));
  }

  return (
    <section className="flex flex-col gap-4 px-4 py-6" aria-labelledby="setup-title">
      <h1 id="setup-title" className="text-2xl font-bold">
        Health Log
      </h1>
      <p className="text-base text-slate-700">
        Record home visits, allergies and follow-ups on this device. It works without internet and
        shares with your team when the network returns.
      </p>
      <p className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-base font-semibold text-amber-900">
        {DEMO_NOTICE}
      </p>
      {message !== undefined && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
          <p className="font-semibold text-red-900">{message}</p>
          <p className="mt-1 text-sm text-red-900">You can start a new team, or try joining again.</p>
        </div>
      )}

      {mode === "start" ? (
        <form onSubmit={submitStart} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Team name</span>
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              autoComplete="off"
              className={input}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Your name</span>
            <input
              type="text"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              autoComplete="off"
              className={input}
            />
          </label>
          <button type="submit" className={primary} disabled={busy}>
            <Plus aria-hidden="true" size={22} />
            Create team
          </button>
        </form>
      ) : (
        <button type="button" className={primary} onClick={() => setMode("start")}>
          <Plus aria-hidden="true" size={22} />
          Start a team
        </button>
      )}

      {mode === "join" ? (
        <form onSubmit={submitJoin} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Paste the join link</span>
            <input
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={link}
              onChange={(e) => setLink(e.target.value)}
              className={input}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Your name</span>
            <input
              type="text"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              autoComplete="off"
              className={input}
            />
          </label>
          <button type="submit" className={secondary} disabled={busy}>
            <LogIn aria-hidden="true" size={22} />
            Join this team
          </button>
        </form>
      ) : (
        <button type="button" className={secondary} onClick={() => setMode("join")}>
          <LogIn aria-hidden="true" size={22} />
          Join a team
        </button>
      )}
    </section>
  );
}
