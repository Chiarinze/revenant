import * as Y from 'yjs';
import {
  recordsMapName,
  valuesMapName,
  talliesMapName,
} from '../store/doc-keys.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * One local change that the server has not yet confirmed.
 * The server has the change once its state vector for `clientId` is at
 * least `clock`.
 */
export interface PendingEntry {
  clientId: number;
  clock: number;
}

/** Reference to one record in one collection. */
export interface RecordRef {
  collection: string;
  recordId: string;
}

/** Plain-data form of the pending list, safe to store in IndexedDB. */
export type SerializedPending = Array<{
  collection: string;
  recordId: string;
  entries: PendingEntry[];
}>;

export type RecordSyncStatus = 'local' | 'synced';

// ---------------------------------------------------------------------------
// PendingTracker
// ---------------------------------------------------------------------------

function trackerKey(collection: string, recordId: string): string {
  return `${collection}/${recordId}`;
}

/**
 * Remembers which records have local changes the server has not confirmed.
 * Pure logic: no network, no storage, no React.
 *
 * Requirements: 5.1, 5.2, 5.4
 */
export class PendingTracker {
  private readonly records = new Map<
    string,
    { collection: string; recordId: string; entries: Map<number, number> }
  >();

  /**
   * Marks a record as having a local change at `clock` from `clientId`.
   * Replaces an older entry for the same record from the same client and
   * keeps entries from other clients.
   */
  markLocal(
    collection: string,
    recordId: string,
    clientId: number,
    clock: number,
  ): void {
    const key = trackerKey(collection, recordId);
    let record = this.records.get(key);
    if (record === undefined) {
      record = { collection, recordId, entries: new Map() };
      this.records.set(key, record);
    }
    const existing = record.entries.get(clientId);
    record.entries.set(
      clientId,
      existing === undefined ? clock : Math.max(existing, clock),
    );
  }

  /**
   * Applies a server state vector. A record is removed only when the vector
   * covers every pending entry for it. Returns the number of records cleared.
   */
  confirm(serverStateVector: Map<number, number>): number {
    let cleared = 0;
    for (const [key, record] of this.records) {
      let covered = true;
      for (const [clientId, clock] of record.entries) {
        if ((serverStateVector.get(clientId) ?? 0) < clock) {
          covered = false;
          break;
        }
      }
      if (covered) {
        this.records.delete(key);
        cleared++;
      }
    }
    return cleared;
  }

  /** `'local'` while the record has unconfirmed changes, otherwise `'synced'`. */
  statusOf(collection: string, recordId: string): RecordSyncStatus {
    return this.records.has(trackerKey(collection, recordId))
      ? 'local'
      : 'synced';
  }

  /** Number of records with unconfirmed changes. */
  count(): number {
    return this.records.size;
  }

  serialize(): SerializedPending {
    return Array.from(this.records.values(), (r) => ({
      collection: r.collection,
      recordId: r.recordId,
      entries: Array.from(r.entries, ([clientId, clock]) => ({
        clientId,
        clock,
      })),
    }));
  }

  /** Replaces the current contents with a previously serialized list. */
  restore(serialized: SerializedPending): void {
    this.records.clear();
    for (const item of serialized) {
      for (const entry of item.entries) {
        this.markLocal(
          item.collection,
          item.recordId,
          entry.clientId,
          entry.clock,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Mapping changed keys to records
// ---------------------------------------------------------------------------

// Matches the name shape built by `textName` in doc-keys.ts:
// `${collection}:text:${recordId}/${field}`.
const TEXT_MARKER = ':text:';

function refFromTopLevelKey(
  typeName: string,
  key: string | null,
): RecordRef | null {
  const textAt = typeName.indexOf(TEXT_MARKER);
  if (textAt > 0) {
    // `collection:text:recordId/field` — the whole Y.Text is one field.
    const rest = typeName.slice(textAt + TEXT_MARKER.length);
    const slash = rest.lastIndexOf('/');
    if (slash <= 0) return null;
    return {
      collection: typeName.slice(0, textAt),
      recordId: rest.slice(0, slash),
    };
  }
  if (key === null) return null;
  const colon = typeName.lastIndexOf(':');
  if (colon <= 0) return null;
  const collection = typeName.slice(0, colon);
  // Compare against the real name builders so a rename in doc-keys.ts
  // cannot silently desynchronise this parser.
  if (typeName === recordsMapName(collection)) {
    return { collection, recordId: key };
  }
  if (typeName === valuesMapName(collection)) {
    // `recordId/field`
    const slash = key.lastIndexOf('/');
    return slash > 0 ? { collection, recordId: key.slice(0, slash) } : null;
  }
  if (typeName === talliesMapName(collection)) {
    // `recordId/field/clientId`
    const last = key.lastIndexOf('/');
    if (last <= 0) return null;
    const second = key.lastIndexOf('/', last - 1);
    return second > 0
      ? { collection, recordId: key.slice(0, second) }
      : null;
  }
  return null;
}

/**
 * Returns the records touched by a transaction, de-duplicated, by mapping
 * every changed key of every top-level type to its record.
 */
export function extractTouchedRecords(
  transaction: Y.Transaction,
): RecordRef[] {
  const doc = transaction.doc;
  const names = new Map<unknown, string>();
  for (const [name, type] of doc.share) names.set(type, name);

  const seen = new Map<string, RecordRef>();
  for (const [type, keys] of transaction.changed) {
    const name = names.get(type);
    if (name === undefined) continue;
    for (const key of keys) {
      const ref = refFromTopLevelKey(name, key);
      if (ref !== null) {
        seen.set(trackerKey(ref.collection, ref.recordId), ref);
      }
    }
  }
  return Array.from(seen.values());
}

// ---------------------------------------------------------------------------
// Local-change listener
// ---------------------------------------------------------------------------

/**
 * Marks records pending whenever this doc makes a local change.
 *
 * Only transactions with `transaction.local === true` and no origin count.
 * Updates applied with `Y.applyUpdate` (from the provider, another tab, or
 * y-indexeddb loading stored data) are never local, and a transaction with
 * an explicit origin is not a user edit, so none of them become pending.
 *
 * Returns an unsubscribe function.
 *
 * Requirements: 5.1, 5.5, 2.4
 */
export function trackLocalChanges(
  doc: Y.Doc,
  tracker: PendingTracker,
  onChange: () => void,
): () => void {
  const handler = (transaction: Y.Transaction): void => {
    if (!transaction.local) return;
    if (transaction.origin !== null && transaction.origin !== undefined) {
      return;
    }
    const touched = extractTouchedRecords(transaction);
    if (touched.length === 0) return;
    const clock = Y.getState(doc.store, doc.clientID);
    for (const ref of touched) {
      tracker.markLocal(ref.collection, ref.recordId, doc.clientID, clock);
    }
    onChange();
  };
  doc.on('afterTransaction', handler);
  return () => doc.off('afterTransaction', handler);
}
