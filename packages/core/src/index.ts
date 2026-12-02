/**
 * Public API for @revenant/core.
 *
 * Apps import only from this file — never from internal subpaths.
 */

// ---------------------------------------------------------------------------
// Schema declaration
// ---------------------------------------------------------------------------

export { value, counter, text } from './schema/kinds.js';
export type { ValueKind, CounterKind, TextKind, FieldKind } from './schema/kinds.js';

export { collection } from './schema/collection.js';
export type {
  FieldMap,
  ValueFields,
  InferRecord,
  CollectionDescriptor,
  CollectionOptions,
} from './schema/collection.js';

export { defineSchema } from './schema/define-schema.js';
export type { Schema, CollectionMap } from './schema/define-schema.js';

// ---------------------------------------------------------------------------
// Space
// ---------------------------------------------------------------------------

export { openSpace } from './space/open-space.js';
export type {
  Space,
  Snapshot,
  SubscribeCallback,
  SyncOptions,
  SyncStatus,
  RecordSyncStatus,
} from './space/open-space.js';

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------
export { generateSpaceId, isValidSpaceId } from './sync/space-id.js';
// ---------------------------------------------------------------------------
// CollectionHandle
// ---------------------------------------------------------------------------

export { CollectionHandle } from './store/collection.js';
// ---------------------------------------------------------------------------
// Natural keys
// ---------------------------------------------------------------------------
export { normalizeKey } from './store/id.js';
