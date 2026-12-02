# Design Document

## Overview
Sync is optional. `openSpace({ id, schema, sync: { host } })` attaches a y-partyserver provider to the space's Y.Doc. A pending tracker records which records each local change touched, and a confirmation round trip (a custom message asking for the server's state vector) turns pending records into synced ones.

## Architecture
- `server/`: a Cloudflare Worker exporting `RevenantRoom extends YServer` (y-partyserver). One Durable Object per space ID. `onLoad` reads the stored document from Durable Object storage; `onSave` writes it (using `callbackOptions` debounce). It handles one custom message, `confirm`, replying with `Y.encodeStateVector(this.document)` (base64). Validates the room name (16–64 chars, `[A-Za-z0-9_-]`) and caps message size.
- `packages/core/src/sync/`:
  - `connect.ts`: creates the `YProvider` (y-partyserver/provider) for the doc, with BroadcastChannel cross-tab sync left on. Maps provider events to `offline | connecting | syncing | synced`.
  - `pending.ts`: the pending tracker. Pure logic, no network, fully unit-testable.
  - `pending-store.ts`: persists the pending list in its own small IndexedDB store (`revenant-pending:${id}`), separate from the Yjs data.
- The core keeps no knowledge of Cloudflare; only `connect.ts` imports the provider.
- Dependency added to core: `y-partyserver` (client provider only), the official Cloudflare library, chosen to avoid writing our own sync protocol.

## Components and Interfaces
```ts
const space = await openSpace({ id, schema, sync: { host: 'revenant-sync.<account>.workers.dev' } });

space.status;                       // 'offline' | 'connecting' | 'syncing' | 'synced'
space.pendingCount;                 // number of pending records
space.recordStatus('products', id); // 'local' | 'synced'
```
- `status`, `pendingCount` and record statuses are read by the snapshot. When any of them changes, the snapshot is marked stale and subscribers are notified (same pattern as `persisted`).
- `generateSpaceId()` is exported: 22 random URL-safe characters (`crypto.getRandomValues`).

## Data Models
- **Tracking local changes:** listen to `doc.on('afterTransaction')`. If `transaction.local` is true and the origin isn't the provider or another tab, collect the record IDs from the changed keys (`c:records` keys, `c:values` keys `recordId/field`, `c:tallies` keys `recordId/field/clientId`, text names `c:text:recordId/field`). For each, store `{ collection, recordId, clientId: doc.clientID, clock: <doc's own clock after the transaction> }`, replacing any older entry for the same record from the same client.
- **Pending list (persisted):** one IndexedDB row per entry, key `collection/recordId/clientId`, value the clock. A local change puts only its own row (keeping the larger clock); a confirmation deletes only the rows the server state vector covers; load reads all rows. This keeps two tabs on one space from overwriting each other's entries. In memory it is a map `collection/recordId` → list of `{ clientId, clock }`. A record is synced when, for every entry, `serverStateVector[clientId] >= clock`.
- **Confirmation:** after a local change while connected (debounced ~300 ms), on reconnect, and after the initial sync, send the custom `confirm` message. Because the WebSocket is ordered and the Durable Object handles messages one at a time, the reply reflects every update sent before the request.

## Error Handling
- No sync host: no provider is created; `status` stays `offline`.
- Server unreachable: the provider retries with backoff; the app keeps working.
- Malformed confirmation reply: ignore it and keep records pending (never mark synced on doubt).
- Pending store unavailable: keep the list in memory and log a warning.

## Correctness Properties

### Property 1: Offline then sync converges
*For any* random edits made on 2–3 copies while disconnected, followed by any sequence of disconnects and reconnects, all copies and the room SHALL end with identical snapshots.
**Validates: Requirements 2.1, 2.2**

### Property 2: Pending clears exactly when confirmed
*For any* sequence of local edits and confirmations, a record SHALL be `synced` if and only if the server state vector covers every pending clock for it.
**Validates: Requirements 5.1, 5.2, 5.4**

### Property 3: Remote changes never become pending
*For any* updates applied from the room or another tab, no record SHALL be marked pending because of them.
**Validates: Requirements 2.4, 5.5**

### Property 4: Pending survives restart
*For any* pending list, closing and reopening the space SHALL restore the same pending records, and a later confirmation SHALL clear them.
**Validates: Requirements 5.3**

## Testing Strategy
- Unit tests for `pending.ts` (pure logic) with property-based tests (fast-check) for Properties 2–4.
- A fake in-memory room (a Y.Doc plus a message queue that can drop and reorder deliveries between disconnects) for Property 1, so convergence is tested without a network.
- Server: unit test the room-name validation and the `confirm` reply. Manual end-to-end test with `wrangler dev` and two browsers, then on the deployed Worker with two phones in airplane mode.