import { generateSpaceId, isValidSpaceId, openSpace, type Space } from "@revenant/core";
import { fail, ok, type Result } from "../lib/result";
import { schema, type HealthSchema } from "../schema";
import type { ParsedJoinLink } from "./join-link";
import {
  clearTeamId,
  getTeamId,
  getWorkerName,
  setTeamId,
  setWorkerName,
} from "./team-store";

export type Team = Space<HealthSchema["collections"]>;

/** Sync host used when `VITE_SYNC_HOST` is not set. */
export const DEFAULT_SYNC_HOST = "revenant-sync.thearinze.workers.dev";

/** Network layer override, for tests only. */
type TransportOverride = Parameters<typeof openSpace>[0]["_transport"];

export interface OpenTeamOptions {
  /** Sync server host. Defaults to `VITE_SYNC_HOST`, then `DEFAULT_SYNC_HOST`. */
  host?: string;
  /** @internal Test-only transport, such as core's fake room. */
  transport?: NonNullable<TransportOverride>;
}

export function syncHost(): string {
  const fromEnv: unknown = import.meta.env["VITE_SYNC_HOST"];
  return typeof fromEnv === "string" && fromEnv.trim() !== "" ? fromEnv.trim() : DEFAULT_SYNC_HOST;
}

/**
 * Opens a team from local storage and starts syncing in the background.
 * Resolves without waiting for the network, so it works offline.
 */
export function openTeam(spaceId: string, options: OpenTeamOptions = {}): Promise<Team> {
  return openSpace({
    id: spaceId,
    schema,
    sync: { host: options.host ?? syncHost() },
    ...(options.transport !== undefined ? { _transport: options.transport } : {}),
  });
}

export interface OpenedTeam {
  spaceId: string;
  space: Team;
}

function cleanName(name: string, what: string): Result<string> {
  const trimmed = name.trim();
  return trimmed === "" ? fail(`Enter ${what}.`) : ok(trimmed);
}

/**
 * Starts a new team with a fresh random ID, writes the team name, and
 * remembers the team and this phone's worker name.
 */
export async function startNewTeam(
  teamName: string,
  workerName: string,
  options: OpenTeamOptions = {},
): Promise<Result<OpenedTeam>> {
  const name = cleanName(teamName, "a team name");
  if (!name.ok) return name;
  const worker = cleanName(workerName, "your name");
  if (!worker.ok) return worker;
  const spaceId = generateSpaceId();
  const space = await openTeam(spaceId, options);
  space.collection("team").create({ name: name.value });
  setTeamId(spaceId);
  setWorkerName(worker.value);
  return ok({ spaceId, space });
}

/**
 * Joins the team named by a successfully parsed join link and remembers it
 * with this phone's worker name. The team name arrives through sync.
 */
export async function joinTeam(
  link: Extract<ParsedJoinLink, { ok: true }>,
  workerName: string,
  options: OpenTeamOptions = {},
): Promise<Result<OpenedTeam>> {
  const worker = cleanName(workerName, "your name");
  if (!worker.ok) return worker;
  const space = await openTeam(link.spaceId, options);
  setTeamId(link.spaceId);
  setWorkerName(worker.value);
  return ok({ spaceId: link.spaceId, space });
}

/**
 * Opens the team saved on this phone, or returns `null` when there is none.
 * A saved ID that is no longer valid is forgotten.
 */
export async function openSavedTeam(options: OpenTeamOptions = {}): Promise<OpenedTeam | null> {
  const spaceId = getTeamId();
  if (spaceId === null) return null;
  if (!isValidSpaceId(spaceId)) {
    clearTeamId();
    return null;
  }
  return { spaceId, space: await openTeam(spaceId, options) };
}

/** Changes this phone's worker name. Only records made afterwards carry the new name. */
export function changeWorkerName(name: string): Result<string> {
  const worker = cleanName(name, "your name");
  if (!worker.ok) return worker;
  if (!setWorkerName(worker.value)) return fail("This device would not save the name.");
  return worker;
}

/** This phone's saved worker name, or an empty string. */
export function currentWorkerName(): string {
  return getWorkerName() ?? "";
}
