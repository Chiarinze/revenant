/**
 * Remembers which team this phone has open and the name of the worker using
 * this phone, so the app can open straight away on the next launch, offline included.
 * Both live only in this phone's localStorage. They are never synced.
 */
const TEAM_KEY = "revenant:health-log:team";
const WORKER_KEY = "revenant:health-log:worker";

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Some browsers throw when storage is blocked.
    return null;
  }
}

function read(key: string, storage: Storage | null): string | null {
  try {
    const value = storage?.getItem(key);
    return value === undefined || value === null || value === "" ? null : value;
  } catch {
    return null;
  }
}

function write(key: string, value: string, storage: Storage | null): boolean {
  try {
    if (storage === null) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function erase(key: string, storage: Storage | null): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/** The saved team ID, or `null` when none is saved or storage is unavailable. */
export function getTeamId(storage: Storage | null = defaultStorage()): string | null {
  return read(TEAM_KEY, storage);
}

/** Saves the team ID. Returns `false` when the browser would not store it. */
export function setTeamId(id: string, storage: Storage | null = defaultStorage()): boolean {
  return write(TEAM_KEY, id, storage);
}

/** Forgets the saved team. The team's data stays on the phone. */
export function clearTeamId(storage: Storage | null = defaultStorage()): void {
  erase(TEAM_KEY, storage);
}

/** This phone's worker name, or `null` when none is saved. */
export function getWorkerName(storage: Storage | null = defaultStorage()): string | null {
  return read(WORKER_KEY, storage);
}

/** Saves this phone's worker name. Returns `false` when the browser would not store it. */
export function setWorkerName(name: string, storage: Storage | null = defaultStorage()): boolean {
  return write(WORKER_KEY, name, storage);
}

export function clearWorkerName(storage: Storage | null = defaultStorage()): void {
  erase(WORKER_KEY, storage);
}
