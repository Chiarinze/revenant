import { parseJoinLink } from "./join-link";
import { joinTeam, openSavedTeam, type OpenedTeam, type OpenTeamOptions } from "./open-team";
import { getWorkerName } from "./team-store";

export type Launch =
  | { kind: "open"; opened: OpenedTeam }
  | {
      kind: "setup";
      /** Why the launch link was rejected. */
      error?: string;
      /** A valid launch link that still needs this worker's name. Filled into the join box. */
      joinText?: string;
    };

/**
 * Decides what the app shows on launch. A join link (`#team=<id>`) joins that
 * team when this phone already knows the worker's name, otherwise setup opens
 * with the link filled in and asks for the name. A bad link goes to setup
 * with the reason. With no link, the team saved on this phone opens straight
 * away. None of this waits for the network.
 */
export async function launch(hash: string, options: OpenTeamOptions = {}): Promise<Launch> {
  if (hash.includes("team=")) {
    const link = parseJoinLink(hash);
    if (!link.ok) return { kind: "setup", error: link.reason };
    const worker = getWorkerName();
    if (worker === null) return { kind: "setup", joinText: link.spaceId };
    const joined = await joinTeam(link, worker, options);
    return joined.ok ? { kind: "open", opened: joined.value } : { kind: "setup", error: joined.error };
  }
  const saved = await openSavedTeam(options);
  return saved === null ? { kind: "setup" } : { kind: "open", opened: saved };
}
