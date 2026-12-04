import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';

import type { Schema, CollectionMap } from '../schema/define-schema.js';
import type { FieldMap, CollectionDescriptor, InferRecord } from '../schema/collection.js';
import { CollectionHandle } from '../store/collection.js';
import {
  PendingTracker,
  trackLocalChanges,
  type RecordSyncStatus,
} from '../sync/pending.js';
import { createPendingStore } from '../sync/pending-store.js';
import {
  connectToSpace,
  createConnection,
  type Connection,
  type NetworkEventTarget,
  type SyncStatus,
  type SyncTransport,
} from '../sync/connect.js';
import { isValidSpaceId } from '../sync/space-id.js';

export type { SyncStatus } from '../sync/connect.js';
export type { RecordSyncStatus } from '../sync/pending.js';

/** Options for syncing a space with a server. */
export interface SyncOptions {
  /** Host of the sync server, for example `revenant.example.workers.dev`. */
  host: string;
}

/** Origin used for updates applied through `space.applyUpdate` without an origin. */
const REMOTE_ORIGIN = Symbol('revenant:remote');

// ---------------------------------------------------------------------------
// Space type
// ---------------------------------------------------------------------------

/**
 * Maps a `CollectionMap` to its handle type: for each collection name `K`,
 * `CollectionHandles<C>[K]` is `CollectionHandle<F>` where `F` is the
 * FieldMap declared for that collection.
 */
type CollectionHandles<C extends CollectionMap> = {
  [K in keyof C]: C[K] extends CollectionDescriptor<infer F>
    ? CollectionHandle<F>
    : never;
};

/**
 * Snapshot shape: for each collection name, an array of plain typed records
 * (the same shape that `collection.all()` returns, including the `id` field).
 */
export type Snapshot<C extends CollectionMap> = {
  [K in keyof C]: C[K] extends CollectionDescriptor<infer F>
    ? (InferRecord<F> & { id: string })[]
    : never;
};

/** Callback registered via `space.subscribe`. */
export type SubscribeCallback = () => void;

/**
 * Public handle for one open space.
 */
export interface Space<C extends CollectionMap> {
  /**
   * Returns the typed `CollectionHandle` for the named collection.
   * TypeScript narrows the return type from the schema, so wrong names
   * fail to compile.
   */
  collection<K extends keyof C & string>(
    name: K,
  ): CollectionHandles<C>[K];

  /**
   * Registers a callback that fires whenever the underlying Y.Doc changes,
   * whether from a local write or a merged `applyUpdate`.
   *
   * Returns an unsubscribe function.
   *
   * Requirements: 4.1
   */
  subscribe(cb: SubscribeCallback): () => void;

  /**
   * Returns a stable snapshot of all collections as plain objects.
   *
   * The same object reference is returned on successive calls until the
   * underlying Y.Doc changes, making this safe to pass to React's
   * `useSyncExternalStore`.
   *
   * Requirements: 4.3
   */
  getSnapshot(): Snapshot<C>;

  /**
   * Whether the browser granted durable storage for this origin.
   * Always `false` in environments where `navigator.storage.persist` is absent.
   * Becomes `true` asynchronously once the browser grants the request.
   *
   * Requirements: 2.1
   */
  readonly persisted: boolean;

  /**
   * Connection status: `'offline'`, `'connecting'`, `'syncing'` or `'synced'`.
   * Always `'offline'` when the space was opened without `sync`.
   *
   * Requirements: 4.1, 4.2
   */
  readonly status: SyncStatus;

  /**
   * Number of pending changes the server has not confirmed: one per local
   * transaction (see `transact`). Repeated edits of one record count once
   * while pending.
   *
   * Requirements: 5.4
   */
  readonly pendingCount: number;

  /** Runs `fn` as one change: one Yjs update, one pending count. Validate before writing, because a throw does not undo earlier writes. */
  transact<T>(fn: () => T): T;

  /**
   * `'local'` while the record has changes saved only on this device,
   * otherwise `'synced'`.
   *
   * Requirements: 5.4
   */
  recordStatus(collection: string, id: string): RecordSyncStatus;

  /**
   * Returns a Uint8Array containing the full Yjs state of the doc,
   * suitable for sending to another copy or persisting externally.
   *
   * Requirements: 5.5
   */
  encodeState(): Uint8Array;

  /**
   * Applies a Yjs update (produced by `encodeState` or by the sync layer)
   * to the local doc. This triggers the update listener, so subscribers
   * are notified.
   *
   * The optional `origin` is passed through to Yjs so the sync layer can
   * identify its own echoed updates and discard them.
   *
   * Requirements: 5.5
   */
  applyUpdate(update: Uint8Array, origin?: unknown): void;

  /**
   * Destroys the IndexedDB provider and the Y.Doc, releasing all resources.
   *
   * Requirements: 2.4
   */
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// openSpace
// ---------------------------------------------------------------------------

/**
 * Opens a space backed by IndexedDB.
 *
 * - Rejects an empty `id` synchronously.
 * - Creates a fresh `Y.Doc`.
 * - Names the IndexedDB database `revenant:<id>`.
 * - Attaches an `IndexeddbPersistence` provider.
 * - Races `provider.whenSynced` against an IndexedDB-availability check
 *   so the promise never hangs when IndexedDB is unavailable.
 * - Builds one `CollectionHandle` per collection declared in the schema.
 * - Calls `navigator.storage.persist()` as a best-effort request in the
 *   background (never awaited on the main path, so Firefox's permission
 *   prompt never blocks openSpace). `space.persisted` is a getter that
 *   returns `true` once granted and notifies subscribers when it changes.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 5.5
 */
export async function openSpace<C extends CollectionMap>({
  id,
  schema,
  sync,
  _transport,
  _createTransport,
  _isOnline,
  _networkEvents,
}: {
  id: string;
  schema: Schema<C>;
  /** Connects the space to a sync server. Without it the space stays offline. */
  sync?: SyncOptions;
  /** @internal Test-only transport override. */
  _transport?: SyncTransport;
  /** @internal Test-only factory, used instead of `_transport` so the connection can recreate it. */
  _createTransport?: () => SyncTransport;
  /** @internal Test-only network check. */
  _isOnline?: () => boolean;
  /** @internal Test-only source of `online` and `offline` events (used with `_transport`). */
  _networkEvents?: NetworkEventTarget | null;
}): Promise<Space<C>> {
  // --- Validate id ---
  if (id.length === 0) {
    throw new Error('openSpace: id must not be empty');
  }
  if (sync !== undefined && !isValidSpaceId(id)) {
    throw new Error(
      'openSpace: id is not a valid space id for sync (use 16 to 64 characters from A-Z, a-z, 0-9, "_" and "-"; generateSpaceId() makes one)',
    );
  }

  // --- Check IndexedDB availability before even creating the provider ---
  if (typeof indexedDB === 'undefined' || indexedDB === null) {
    throw new Error(
      'openSpace: IndexedDB is not available in this environment',
    );
  }

  // --- Probe IndexedDB with a quick open to surface quota/policy blocks ---
  // After probing, delete the probe database so it doesn't accumulate.
  await new Promise<void>((resolve, reject) => {
    try {
      const req = indexedDB.open('__revenant_probe__');
      req.onerror = () =>
        reject(
          new Error(
            'openSpace: IndexedDB is unavailable or access was denied',
          ),
        );
      req.onsuccess = () => {
        req.result.close();
        // Delete the probe database to avoid leaving it behind.
        try {
          indexedDB.deleteDatabase('__revenant_probe__');
        } catch {
          // Best effort — ignore deletion errors.
        }
        resolve();
      };
      // The first open may trigger onupgradeneeded before onsuccess.
      req.onupgradeneeded = () => {
        // Nothing to set up — just let it complete so onsuccess fires.
      };
    } catch (e) {
      reject(
        new Error(
          `openSpace: IndexedDB is unavailable or access was denied (${String(e)})`,
        ),
      );
    }
  });

  const doc = new Y.Doc();

  // Name the database with the revenant: prefix.
  const dbName = `revenant:${id}`;
  const provider = new IndexeddbPersistence(dbName, doc);

  // Wait until all locally-persisted updates have been applied to the doc.
  await provider.whenSynced;

  // --- Pending list (local IndexedDB, never the network) ---
  // Loaded and restored before the tracker is attached, so no local change
  // made after openSpace returns is missed.
  const pendingStore = createPendingStore(id);
  const tracker = new PendingTracker();
  tracker.restore(await pendingStore.load());

  // --- Best-effort durable storage request (non-blocking) ---
  // We deliberately do NOT await this. Firefox may show a prompt, and we
  // must not block openSpace on user interaction. `persistedFlag` is updated
  // in the background; the getter below reflects it once it resolves.
  let persistedFlag = false;

  // Closed flag — set to true in close(); guards every public method.
  let closed = false;

  // Snapshot state: stale=true initially so the first call always builds.
  // Declared here (before the persist IIFE) so the IIFE can set stale=true.
  let stale = true;
  let cachedSnapshot: Snapshot<C> | null = null;

  void (async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage != null &&
        typeof navigator.storage.persist === 'function'
      ) {
        const granted = await navigator.storage.persist();
        // If the space was closed while we waited, do nothing.
        if (closed) return;
        if (granted && !persistedFlag) {
          persistedFlag = true;
          // Mark snapshot stale so useSyncExternalStore re-renders.
          stale = true;
          // Notify subscribers so UI can react to the granted state.
          notifySubscribers();
        }
      }
    } catch {
      // Ignore — best effort only.
    }
  })();

  // --- Build one CollectionHandle per collection ---
  const handles = {} as CollectionHandles<C>;
  for (const [name, descriptor] of Object.entries(schema.collections) as [
    keyof C & string,
    CollectionDescriptor<FieldMap>,
  ][]) {
    (handles as Record<string, CollectionHandle<FieldMap>>)[name] =
      new CollectionHandle(name, descriptor, doc);
  }

  // --- Subscription state ---
  const subscribers = new Set<SubscribeCallback>();

  function notifySubscribers(): void {
    for (const cb of subscribers) {
      try {
        cb();
      } catch (err) {
        // Report the error but don't let it break the notification loop.
        console.error('openSpace: subscriber threw an error', err);
      }
    }
  }

  // Listen to every update on the doc (local writes AND applyUpdate).
  doc.on('update', () => {
    stale = true;
    notifySubscribers();
  });

  // --- Pending tracking ---
  // The doc 'update' listener above marks the snapshot stale and notifies
  // after this runs, so record statuses are already current by then.
  const stopTracking = trackLocalChanges(doc, tracker, (marks) => {
    for (const mark of marks) {
      pendingStore
        .markLocal(mark.collection, mark.recordId, mark.clientId, mark.clock)
        .catch((err: unknown) => {
          console.warn('Revenant: could not save pending change', err);
        });
    }
    connection?.notifyLocalChange();
  });

  // --- Sync connection (never awaited) ---
  function handleConfirm(stateVector: Map<number, number>): void {
    if (closed) return;
    // Records clearing changes `recordStatus` even when `pendingCount` stays the same.
    const cleared = tracker.confirm(stateVector);
    pendingStore.confirm(stateVector).catch((err: unknown) => {
      console.warn('Revenant: could not save confirmation', err);
    });
    if (cleared > 0) {
      stale = true;
      notifySubscribers();
    }
  }

  let connection: Connection | null = null;
  if (sync !== undefined) {
    connection =
      _transport !== undefined || _createTransport !== undefined
        ? createConnection({
            onConfirm: handleConfirm,
            transport: _transport,
            createTransport: _createTransport,
            isOnline: _isOnline,
            networkEvents: _networkEvents,
          })
        : connectToSpace(doc, id, sync.host, handleConfirm);
    connection.onStatusChange(() => {
      if (closed) return;
      stale = true;
      notifySubscribers();
    });
    connection.connect();
  }

  // ---------------------------------------------------------------------------
  // Space implementation
  // ---------------------------------------------------------------------------

  const space: Space<C> = {
    get persisted(): boolean {
      return persistedFlag;
    },

    get status(): SyncStatus {
      return connection?.status ?? 'offline';
    },

    get pendingCount(): number {
      return tracker.count();
    },

    transact<T>(fn: () => T): T {
      if (closed) throw new Error('space is closed');
      // No origin: an origin would stop the change counting as a local edit.
      return doc.transact(fn);
    },

    recordStatus(collectionName: string, recordId: string): RecordSyncStatus {
      return tracker.statusOf(collectionName, recordId);
    },

    collection<K extends keyof C & string>(name: K): CollectionHandles<C>[K] {
      if (closed) throw new Error('space is closed');
      const handle = (handles as Record<string, CollectionHandle<FieldMap>>)[name];
      if (handle === undefined) {
        throw new Error(`Collection "${name}" is not declared in this schema`);
      }
      return handle as CollectionHandles<C>[K];
    },

    subscribe(cb: SubscribeCallback): () => void {
      if (closed) throw new Error('space is closed');
      subscribers.add(cb);
      return () => {
        subscribers.delete(cb);
      };
    },

    getSnapshot(): Snapshot<C> {
      if (closed) throw new Error('space is closed');
      if (!stale && cachedSnapshot !== null) {
        return cachedSnapshot;
      }

      const snap = {} as Snapshot<C>;
      for (const name of Object.keys(schema.collections) as (keyof C & string)[]) {
        const handle = (handles as Record<string, CollectionHandle<FieldMap> | undefined>)[name];
        // handle is always defined here: we iterate over schema.collections keys,
        // and we built handles for every one of those keys above.
        if (handle !== undefined) {
          (snap as Record<string, unknown[]>)[name] = handle.all();
        }
      }

      cachedSnapshot = snap;
      stale = false;
      return cachedSnapshot;
    },

    encodeState(): Uint8Array {
      if (closed) throw new Error('space is closed');
      return Y.encodeStateAsUpdate(doc);
    },

    applyUpdate(update: Uint8Array, origin?: unknown): void {
      if (closed) throw new Error('space is closed');
      // A distinct origin (and `local: false`) keeps these out of pending.
      Y.applyUpdate(doc, update, origin ?? REMOTE_ORIGIN);
      // The doc's 'update' listener fires automatically, so subscribers
      // are notified and the snapshot is marked stale.
    },

    async close(): Promise<void> {
      // Idempotent — subsequent calls are a no-op.
      if (closed) return;
      closed = true;
      // Mark every collection handle closed so operations on them throw.
      for (const handle of Object.values(handles) as CollectionHandle<FieldMap>[]) {
        handle.markClosed();
      }
      connection?.destroy();
      stopTracking();
      // Flushes waiting pending writes.
      await pendingStore.close();
      await provider.destroy();
      doc.destroy();
      // Clear all subscribers so no callbacks fire after close.
      subscribers.clear();
    },
  };

  return space;
}
