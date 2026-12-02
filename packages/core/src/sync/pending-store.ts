import type { SerializedPending } from './pending.js';

const STORE_NAME = 'pending';
const LIST_KEY = 'list';
const DEFAULT_DEBOUNCE_MS = 50;

/**
 * Persists the pending list in its own small IndexedDB database,
 * `revenant-pending:${id}`, separate from the Yjs data.
 *
 * Requirements: 5.3
 */
export interface PendingStore {
  /** Reads the saved list. Resolves to `[]` when nothing was saved. */
  load(): Promise<SerializedPending>;
  /**
   * Saves the list. Writes are coalesced: calls close together produce one
   * write of the latest value. Resolves once that value is written.
   */
  save(serialized: SerializedPending): Promise<void>;
  /** Writes any waiting value, then releases the database. */
  close(): Promise<void>;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

/**
 * Opens the pending store for a space. Never rejects: if IndexedDB is
 * unavailable or fails, the store keeps the list in memory and logs a warning.
 */
export function createPendingStore(
  id: string,
  options: { debounceMs?: number } = {},
): PendingStore {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const dbName = `revenant-pending:${id}`;

  let memory: SerializedPending = [];
  let useMemory = false;
  let closed = false;
  let dbPromise: Promise<IDBDatabase> | null = null;

  let waiting: SerializedPending | null = null;
  let waiters: Array<() => void> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();

  function fallBack(reason: unknown): void {
    if (!useMemory) {
      useMemory = true;
      console.warn(
        `revenant: pending list for "${id}" cannot use IndexedDB; keeping it in memory only`,
        reason,
      );
    }
  }

  function getDb(): Promise<IDBDatabase> | null {
    if (useMemory) return null;
    if (typeof indexedDB === 'undefined' || indexedDB === null) {
      fallBack('IndexedDB is not available');
      return null;
    }
    if (dbPromise === null) {
      dbPromise = openDb(dbName);
    }
    return dbPromise;
  }

  async function writeNow(value: SerializedPending): Promise<void> {
    memory = value;
    const opening = getDb();
    if (opening === null) return;
    try {
      const db = await opening;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, LIST_KEY);
      await transactionDone(tx);
    } catch (error) {
      fallBack(error);
    }
  }

  function flush(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const value = waiting;
    const release = waiters;
    waiting = null;
    waiters = [];
    if (value === null) return inFlight;
    // Chain writes so an older value can never land after a newer one.
    inFlight = inFlight.then(() => writeNow(value)).then(() => {
      for (const resolve of release) resolve();
    });
    return inFlight;
  }

  return {
    async load(): Promise<SerializedPending> {
      const opening = getDb();
      if (opening === null) return memory;
      try {
        const db = await opening;
        const tx = db.transaction(STORE_NAME, 'readonly');
        const stored = await requestToPromise(
          tx.objectStore(STORE_NAME).get(LIST_KEY),
        );
        if (Array.isArray(stored)) {
          memory = stored as SerializedPending;
        }
        return memory;
      } catch (error) {
        fallBack(error);
        return memory;
      }
    },

    save(serialized: SerializedPending): Promise<void> {
      if (closed) return Promise.resolve();
      waiting = serialized;
      memory = serialized;
      const done = new Promise<void>((resolve) => waiters.push(resolve));
      if (timer === null) {
        timer = setTimeout(() => {
          timer = null;
          void flush();
        }, debounceMs);
      }
      return done;
    },

    async close(): Promise<void> {
      if (closed) return;
      await flush();
      closed = true;
      if (dbPromise !== null) {
        try {
          (await dbPromise).close();
        } catch {
          // The open already failed and was reported by fallBack.
        }
        dbPromise = null;
      }
    },
  };
}
