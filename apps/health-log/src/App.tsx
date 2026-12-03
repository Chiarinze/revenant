import { useCallback, useEffect, useState } from "react";
import { FollowUpsScreen } from "./features/followups/followups-screen";
import { InstallPrompt } from "./features/install/install-prompt";
import { PatientScreen } from "./features/patients/patient-screen";
import { PatientsScreen } from "./features/patients/patients-screen";
import { ReferralsScreen } from "./features/referrals/referrals-screen";
import { SetupScreen, type OkJoinLink } from "./features/setup/setup-screen";
import { NoTeamBar, TeamStatusBar } from "./features/status/status-bar";
import { TeamScreen } from "./features/team/team-screen";
import { VisitDetail } from "./features/visits/visit-detail";
import { VisitForm } from "./features/visits/visit-form";
import type { Result } from "./lib/result";
import { launch } from "./space/launch";
import {
  currentWorkerName,
  joinTeam,
  startNewTeam,
  type OpenedTeam,
  type OpenTeamOptions,
} from "./space/open-team";

type Phase =
  | { name: "loading" }
  | { name: "setup"; error?: string | undefined; joinText?: string | undefined }
  | { name: "team"; opened: OpenedTeam };

type Tab = "patients" | "followups" | "referrals" | "team";

const TABS: { id: Tab; label: string }[] = [
  { id: "patients", label: "Patients" },
  { id: "followups", label: "Follow-ups" },
  { id: "referrals", label: "Referrals" },
  { id: "team", label: "Team" },
];

/** A screen opened from a list, on top of the current tab. */
type Sheet =
  | { name: "patient"; patientId: string }
  | { name: "record"; patientId: string }
  | { name: "visit"; visitId: string; patientId: string }
  | null;

export interface AppProps {
  /** The page's `#...` part. Defaults to the current page. */
  hash?: string;
  /** Test-only options for opening teams, such as the sync host. */
  teamOptions?: OpenTeamOptions;
}

/** Removes `#team=...` from the address bar so a reload does not join again. */
function clearHash() {
  if (window.location.hash !== "") {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

const frame = "mx-auto flex min-h-dvh max-w-md flex-col";

/**
 * Chooses between setup and the team's screens with plain state. Screens of
 * an open team all show the sync status. Before a team exists there is
 * nothing to sync, so the bar only says so.
 */
export function App({ hash, teamOptions = {} }: AppProps) {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  // Read once. Later changes to the prop must not reopen anything.
  const [startHash] = useState(() => hash ?? window.location.hash);
  const [options] = useState(teamOptions);

  useEffect(() => {
    let cancelled = false;
    void launch(startHash, options)
      .then((result) => {
        if (cancelled) {
          // The effect ran twice (React StrictMode in development). Release this copy.
          if (result.kind === "open") void result.opened.space.close();
          return;
        }
        clearHash();
        setPhase(
          result.kind === "open"
            ? { name: "team", opened: result.opened }
            : { name: "setup", error: result.error, joinText: result.joinText },
        );
      })
      .catch(() => {
        if (!cancelled) setPhase({ name: "setup", error: "Could not open the saved team on this phone." });
      });
    return () => {
      cancelled = true;
    };
  }, [startHash, options]);

  const start = useCallback(
    async (teamName: string, workerName: string): Promise<Result<unknown>> => {
      const result = await startNewTeam(teamName, workerName, options);
      if (result.ok) setPhase({ name: "team", opened: result.value });
      return result;
    },
    [options],
  );

  const join = useCallback(
    async (link: OkJoinLink, workerName: string): Promise<Result<unknown>> => {
      const result = await joinTeam(link, workerName, options);
      if (result.ok) setPhase({ name: "team", opened: result.value });
      return result;
    },
    [options],
  );

  if (phase.name === "loading") {
    return (
      <div className={frame}>
        <NoTeamBar message="No team on this phone yet" />
      </div>
    );
  }
  if (phase.name === "setup") {
    return (
      <div className={frame}>
        <NoTeamBar message="No team on this phone yet" />
        <main className="flex-1">
          <SetupScreen onStart={start} onJoin={join} error={phase.error} joinText={phase.joinText} />
        </main>
      </div>
    );
  }
  return <TeamShell opened={phase.opened} />;
}

/** The screens of an open team, with tabs, the status bar and the install line. */
function TeamShell({ opened }: { opened: OpenedTeam }) {
  const { space, spaceId } = opened;
  const [tab, setTab] = useState<Tab>("patients");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [worker, setWorker] = useState(() => currentWorkerName());

  const openPatient = useCallback((patientId: string) => setSheet({ name: "patient", patientId }), []);

  function goToTab(next: Tab) {
    setTab(next);
    setSheet(null);
  }

  return (
    <div className={frame}>
      <TeamStatusBar space={space} />
      <InstallPrompt space={space} />
      <main className="flex-1 pb-24">
        {sheet?.name === "patient" ? (
          <PatientScreen
            space={space}
            worker={worker}
            patientId={sheet.patientId}
            onBack={() => setSheet(null)}
            onRecordVisit={() => setSheet({ name: "record", patientId: sheet.patientId })}
            onOpenVisit={(visitId) => setSheet({ name: "visit", visitId, patientId: sheet.patientId })}
          />
        ) : sheet?.name === "record" ? (
          <VisitForm
            space={space}
            worker={worker}
            patientId={sheet.patientId}
            onDone={(visitId) => setSheet({ name: "visit", visitId, patientId: sheet.patientId })}
            onCancel={() => setSheet({ name: "patient", patientId: sheet.patientId })}
          />
        ) : sheet?.name === "visit" ? (
          <VisitDetail
            space={space}
            worker={worker}
            visitId={sheet.visitId}
            onBack={() => setSheet({ name: "patient", patientId: sheet.patientId })}
          />
        ) : (
          <>
            {tab === "patients" && <PatientsScreen space={space} worker={worker} onOpenPatient={openPatient} />}
            {tab === "followups" && <FollowUpsScreen space={space} onOpenPatient={openPatient} />}
            {tab === "referrals" && <ReferralsScreen space={space} worker={worker} onOpenPatient={openPatient} />}
            {tab === "team" && (
              <TeamScreen space={space} spaceId={spaceId} worker={worker} onWorkerChange={setWorker} />
            )}
          </>
        )}
      </main>
      <nav
        aria-label="Main"
        className="fixed bottom-0 left-1/2 z-10 grid w-full max-w-md -translate-x-1/2 grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id && sheet === null ? "page" : undefined}
            onClick={() => goToTab(id)}
            className={`min-h-16 text-sm font-bold ${
              tab === id ? "bg-teal-50 text-teal-800 underline underline-offset-4" : "text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
