import { useState, type FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import { usePatients, useSpace } from "../../hooks/useSpace";
import { buildJoinLink } from "../../space/join-link";
import { changeWorkerName, type Team } from "../../space/open-team";
import { DEMO_NOTICE } from "../setup/setup-screen";
import { Disclosure } from "../ui/disclosure";
import { card, errorBox, primaryButton, secondaryButton, textInput } from "../ui/styles";
import { loadDemoData } from "./demo-data";
import { QrCode } from "./qr-code";

export const ABOUT_POINTS: readonly string[] = [
  "Anyone who has the join link can see everything in this team. There are no accounts.",
  "The server keeps a copy of your data so other devices can get it. It is not encrypted.",
  "There is no analytics and there are no third-party trackers.",
  "Your data stays on this device and works without internet. It syncs when the network returns.",
];

export interface TeamScreenProps {
  space: Team;
  spaceId: string;
  /** This device's worker name. */
  worker: string;
  onWorkerChange: (name: string) => void;
  /** Where the app is served. Defaults to this page's origin. */
  origin?: string;
}

/** Join link and QR code, the worker's name, the demo notice and "About this demo". */
export function TeamScreen({ space, spaceId, worker, onWorkerChange, origin = window.location.origin }: TeamScreenProps) {
  const snapshot = useSpace(space);
  const patients = usePatients(space);
  const teamName = snapshot.team[0]?.name;
  const link = buildJoinLink(origin, spaceId);
  const [copyNote, setCopyNote] = useState<string | undefined>(undefined);
  const [name, setName] = useState(worker);
  const [nameNote, setNameNote] = useState<{ ok: boolean; text: string } | undefined>(undefined);
  const [demoError, setDemoError] = useState<string | undefined>(undefined);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyNote("Link copied.");
    } catch {
      setCopyNote("Could not copy. Touch the link, select it and copy it.");
    }
  }

  function saveName(event: FormEvent) {
    event.preventDefault();
    const result = changeWorkerName(name);
    if (!result.ok) {
      setNameNote({ ok: false, text: result.error });
      return;
    }
    onWorkerChange(result.value);
    setName(result.value);
    setNameNote({ ok: true, text: "Name saved. New records will carry this name." });
  }

  function loadDemo() {
    const result = loadDemoData(space, worker);
    setDemoError(result.ok ? undefined : result.error);
  }

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="team-title">
      <h1 id="team-title" className="text-2xl font-bold">
        {teamName !== undefined && teamName !== "" ? teamName : "Team"}
      </h1>
      <p className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-base font-semibold text-amber-900">
        {DEMO_NOTICE}
      </p>

      <form onSubmit={saveName} className={`${card} flex flex-col gap-2`}>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Your name on this device</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={textInput} />
        </label>
        <button type="submit" className={secondaryButton}>
          <Check aria-hidden="true" size={20} />
          Save name
        </button>
        {nameNote !== undefined && (
          <p
            {...(nameNote.ok ? { "aria-live": "polite" as const } : { role: "alert" })}
            className={nameNote.ok ? "font-semibold text-teal-800" : errorBox}
          >
            {nameNote.text}
          </p>
        )}
      </form>

      <h2 className="text-xl font-bold">Add another device</h2>
      <p className="text-base text-slate-700">Open this link on the other device to join this team.</p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Join link</span>
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className={textInput} />
      </label>
      <QrCode text={link} label="QR code that joins this team" />
      <p className="text-center text-sm text-slate-700">On the other device, open the camera and point it at this code.</p>
      <button type="button" onClick={() => void copy()} className={primaryButton}>
        <Copy aria-hidden="true" size={22} />
        Copy link
      </button>
      <p aria-live="polite" className="min-h-6 font-semibold text-teal-800">
        {copyNote}
      </p>

      {patients.length === 0 && (
        <div className={`${card} flex flex-col gap-2`}>
          <p className="text-base text-slate-700">Want to try the app? Load a few made-up patients.</p>
          <button type="button" onClick={loadDemo} className={secondaryButton}>
            Load demo patients
          </button>
          {demoError !== undefined && (
            <p role="alert" className={errorBox}>
              {demoError}
            </p>
          )}
        </div>
      )}

      <Disclosure label="About this demo">
        <div className={card}>
          <h2 className="text-lg font-bold">About this demo</h2>
          <ul className="mt-2 list-disc pl-5 text-base text-slate-800">
            {ABOUT_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </Disclosure>
    </section>
  );
}
