import type { SerializedPending } from './pending.js';
const STORE_NAME = 'pending';
const DEFAULT_DEBOUNCE_MS = 50;
/**
 * Persists the pending list in its own small IndexedDB database,
 * `revenant-pending:${id}`, separate from the Yjs data.
 *
 * Storage is one row per entry: key `collection/recordId/clientId`, value
 * the clock. Two tabs of one space share the database, and each write
 * touches only its own rows, so one tab never overwrites the other's
 * entries. Each batch of changes runs in one read-write transaction, which
 * IndexedDB serializes across tabs.
 *
 * Collection names cannot contain "/" (see `defineSchema`), and the client
 * ID is a number, so a key is parsed as: collection up to the first "/",
 * client ID after the last "/", record ID in between.
 *
 * Requirements: 5.3
 */
export interface PendingStore {
  /** Reads all rows. Resolves to `[]` when nothing was saved. */
  load(): Promise<SerializedPending>;
  /**
   * Records a local change. Keeps the larger clock when the row exists.
   * Writes are batched; resolves once the batch is written.
   */
  markLocal(
    collection: string,
    recordId: string,
    clientId: number,
    clock: number,
  ): Promise<void>;
  /**
   * Deletes every row the server state vector covers
   * (`serverStateVector[clientId] >= clock`) and no other row.
   * Writes are batched; resolves once the batch is written.
   */
  confirm(serverStateVector: Map<number, number>): Promise<void>;
  /** Writes any waiting changes, then releases the database. */
  close(): Promise<void>;
}
type Op =
  | { kind: 'put'; key: string; clock: number }
  | { kind: 'confirm'; vector: Map<number, number> };
function rowKey(collection: string, recordId: string, clientId: number): string {
  return `${collection}/${recordId}/${clientId}`;
}
interface Row {
  collection: string;
  recordId: string;
  clientId: number;
  clock: number;
}
function parseRow(key: unknown, value: unknown): Row | null {
  if (typeof key !== 'string') return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const first = key.indexOf('/');
  const last = key.lastIndexOf('/');
  if (first <= 0 || last <= first) return null;
  const clientId = Number(key.slice(last + 1));
  if (!Number.isInteger(clientId)) return null;
  return {
    collection: key.slice(0, first),
    recordId: key.slice(first + 1, last),
    clientId,
    clock: value,
  };
}
function covered(row: Row, vector: Map<number, number>): boolean {
  return (vector.get(row.clientId) ?? 0) >= row.clock;
}
function group(rows: Row[]): SerializedPending {
  const records = new Map<string, SerializedPending[number]>();
  for (const row of rows) {
    const key = `${row.collection}/${row.recordId}`;
    let record = records.get(key);
    if (record === undefined) {
      record = {
        collection: row.collection,
        recordId: row.recordId,
        entries: [],
      };
      records.set(key, record);
    }
    record.entries.push({ clientId: row.clientId, clock: row.clock });
  }
  return Array.from(records.values());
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
 * unavailable or fails, the store keeps the rows in memory and logs a warning.
 */
export function createPendingStore(
  id: string,
  options: { debounceMs?: number } = {},
): PendingStore {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const dbName = `revenant-pending:${id}`;
  // Mirror of what this store instance has written; the source of truth
  // only when IndexedDB is unavailable.
  const memory = new Map<string, number>();
  let useMemory = false;
  let closed = false;
  let dbPromise: Promise<IDBDatabase> | null = null;
  let ops: Op[] = [];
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
  function applyToMemory(op: Op): void {
    if (op.kind === 'put') {
      memory.set(op.key, Math.max(memory.get(op.key) ?? 0, op.clock));
      return;
    }
    for (const [key, clock] of Array.from(memory)) {
      const row = parseRow(key, clock);
      if (row !== null && covered(row, op.vector)) memory.delete(key);
    }
  }
  async function writeBatch(batch: Op[]): Promise<void> {
    const opening = getDb();
    if (opening === null) return;
    try {
      const db = await opening;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const op of batch) {
        if (op.kind === 'put') {
          const existing: unknown = await requestToPromise(store.get(op.key));
          const clock =
            typeof existing === 'number' ? Math.max(existing, op.clock) : op.clock;
          store.put(clock, op.key);
        } else {
          const keys = await requestToPromise(store.getAllKeys());
          const values = await requestToPromise(store.getAll());
          keys.forEach((key, i) => {
            const row = parseRow(key, values[i]);
            if (row !== null && covered(row, op.vector)) store.delete(key);
          });
        }
      }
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
    const batch = ops;
    const release = waiters;
    ops = [];
    waiters = [];
    if (batch.length === 0) return inFlight;
    // Chain batches so an older batch can never land after a newer one.
    inFlight = inFlight
      .then(() => writeBatch(batch))
      .then(() => {
        for (const resolve of release) resolve();
      });
    return inFlight;
  }
  function enqueue(op: Op): Promise<void> {
    if (closed) return Promise.resolve();
    applyToMemory(op);
    ops.push(op);
    const done = new Promise<void>((resolve) => waiters.push(resolve));
    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        void flush();
      }, debounceMs);
    }
    return done;
  }
  function memoryRows(): Row[] {
    const rows: Row[] = [];
    for (const [key, clock] of memory) {
      const row = parseRow(key, clock);
      if (row !== null) rows.push(row);
    }
    return rows;
  }
  return {
    async load(): Promise<SerializedPending> {
      await flush();
      const opening = getDb();
      if (opening === null) return group(memoryRows());
      try {
        const db = await opening;
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const keys = await requestToPromise(store.getAllKeys());
        const values = await requestToPromise(store.getAll());
        const rows: Row[] = [];
        memory.clear();
        keys.forEach((key, i) => {
          const row = parseRow(key, values[i]);
          if (row === null) return;
          rows.push(row);
          memory.set(String(key), row.clock);
        });
        return group(rows);
      } catch (error) {
        fallBack(error);
        return group(memoryRows());
      }
    },
    markLocal(collection, recordId, clientId, clock) {
      return enqueue({
        kind: 'put',
        key: rowKey(collection, recordId, clientId),
        clock,
      });
    },
    confirm(serverStateVector) {
      return enqueue({ kind: 'confirm', vector: new Map(serverStateVector) });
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
