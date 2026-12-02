/**
 * Remembers which shop this phone has open, so the app can open it straight
 * away on the next launch, offline included.
 */
const STORAGE_KEY = "revenant:stock-book:shop";

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Some browsers throw when storage is blocked.
    return null;
  }
}

/** The saved shop ID, or `null` when none is saved or storage is unavailable. */
export function getShopId(storage: Storage | null = defaultStorage()): string | null {
  try {
    const id = storage?.getItem(STORAGE_KEY);
    return id === undefined || id === null || id === "" ? null : id;
  } catch {
    return null;
  }
}

/** Saves the shop ID. Returns `false` when the browser would not store it. */
export function setShopId(id: string, storage: Storage | null = defaultStorage()): boolean {
  try {
    if (storage === null) return false;
    storage.setItem(STORAGE_KEY, id);
    return true;
  } catch {
    return false;
  }
}

/** Forgets the saved shop. The shop's data stays on the phone. */
export function clearShopId(storage: Storage | null = defaultStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do.
  }
}
