/** Remembers on this phone that the worker closed the storage and install line. */
const STORAGE_KEY = "revenant:health-log:notice-dismissed";

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Some browsers throw when storage is blocked.
    return null;
  }
}

export function isNoticeDismissed(storage: Storage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissNotice(storage: Storage | null = defaultStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, "1");
  } catch {
    // The line comes back next time. Nothing else to do.
  }
}
