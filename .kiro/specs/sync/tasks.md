# Implementation Plan: Sync

## Overview

Implementation is in TypeScript (strict mode), matching the design. Work proceeds from pure logic (pending tracker, id generator) to persistence, then the provider wrapper, then `openSpace` integration, and finally the server. Every task that touches a package is only done when `pnpm typecheck` and `pnpm test` pass in that package (`packages/core`, `server`). Files are edited only with file-editing tools, never shell commands or scripts. Core's public API is exported only from `packages/core/src/index.ts`. Tests sit next to the code as `*.test.ts`, using Vitest and fast-check.

## Tasks

- [ ] 1. Add the y-partyserver dependency to core and scaffold the sync folder
  - Why this dependency: `y-partyserver` is the official Cloudflare client/server library for Yjs over Durable Objects. It gives us the WebSocket provider, reconnect with backoff, the Yjs sync protocol and custom-message support, so we do not write and maintain our own sync protocol. Only the client provider (`y-partyserver/provider`) is imported by core, and only from `connect.ts`. Record this reasoning in the `docs/` architecture notes or the commit message.
  - Add `y-partyserver` to `packages/core/package.json` by editing the file, then run `pnpm install` to update the lockfile.
  - Create `packages/core/src/sync/` with empty module stubs: `pending.ts`, `pending-store.ts`, `connect.ts`, `space-id.ts`.
  - Confirm `packages/core` still has no dependency on React or any app.
  - _Requirements: 1.1, 2.1_

- [ ] 2. Implement `generateSpaceId`
  - [ ] 2.1 Implement `generateSpaceId()` in `packages/core/src/sync/space-id.ts`
    - Return 22 random URL-safe characters (`[A-Za-z0-9_-]`) using `crypto.getRandomValues`, with no modulo bias (rejection sampling or a 64-character alphabet with a 6-bit mask).
    - Export a shared `isValidSpaceId` helper (16–64 chars, `[A-Za-z0-9_-]`) for reuse by the server rules.
    - Export `generateSpaceId` from `packages/core/src/index.ts`.
    - _Requirements: 6.1_

  - [ ] 2.2 Write unit tests for `generateSpaceId`
    - Test length 22, allowed characters only, and that many calls produce no duplicates.
    - Test `isValidSpaceId` accepts 16 and 64 characters and rejects 15, 65, and characters outside the set.
    - File: `packages/core/src/sync/space-id.test.ts`
    - _Requirements: 6.1_

- [ ] 3. Implement the pending tracker (pure logic)
  - [ ] 3.1 Implement `pending.ts`
    - Define `PendingEntry { clientId: number; clock: number }` and a `PendingTracker` holding a map `collection/recordId` → entries.
    - `markLocal(collection, recordId, clientId, clock)`: replace any older entry for the same record from the same client; keep entries from other clients.
    - `confirm(serverStateVector: Map<number, number>)`: remove a record only when, for every entry, `serverStateVector[clientId] >= clock`.
    - `statusOf(collection, recordId)`: `'local'` if pending, otherwise `'synced'`. `count()`, `serialize()` and `restore()` for persistence.
    - Add `extractTouchedRecords(transaction)`: map changed keys to record references (`c:records` keys, `c:values` keys `recordId/field`, `c:tallies` keys `recordId/field/clientId`, text names `c:text:recordId/field`). Reuse key helpers from `packages/core/src/store/doc-keys.ts`.
    - No network code and no React in this file.
    - _Requirements: 5.1, 5.2, 5.4_

  - [ ] 3.2 Add a local-change listener helper
    - In `pending.ts`, implement `trackLocalChanges(doc, tracker, onChange)` using `doc.on('afterTransaction')`.
    - Record a change only when `transaction.local` is true and the origin is not the provider or another tab; read the clock from the doc's own state vector after the transaction.
    - Return an unsubscribe function.
    - Also ignore updates applied by y-indexeddb on load (they are not new local changes)
    - _Requirements: 5.1, 5.5, 2.4_

  - [ ] 3.3 Write property test for pending clearing
    - **Property 2: Pending clears exactly when confirmed**
    - Generate random sequences of `markLocal` and `confirm` operations with fast-check; check against a simple reference model that a record is `synced` if and only if the state vector covers every pending clock for it.
    - **Validates: Requirements 5.1, 5.2, 5.4**
    - File: `packages/core/src/sync/pending.test.ts`

  - [ ] 3.4 Write property test that remote changes never become pending
    - **Property 3: Remote changes never become pending**
    - Generate random edits on a second doc, apply them to the tracked doc as updates with a provider origin and with a tab origin, and check `count()` stays 0 and no record is `local`. Also check that local edits on the tracked doc are still marked.
    - **Validates: Requirements 2.4, 5.5**
    - File: `packages/core/src/sync/pending.test.ts`

  - [ ] 3.5 Write unit tests for the pending tracker
    - Cover same-record same-client replacement, multi-client entries, partial coverage by the state vector, and extraction of record IDs from each key type (records, values, tallies, text).
    - _Requirements: 5.1, 5.2_

- [ ] 4. Implement the pending store (persistence)
  - [ ] 4.1 Implement `pending-store.ts`
    - Persist the pending list in its own small IndexedDB database named `revenant-pending:${id}`, separate from the Yjs data.
    - API: `load(): Promise<Serialized>`, `save(serialized): Promise<void>`, `close()`. Debounce or coalesce writes.
    - If IndexedDB is unavailable or errors, fall back to an in-memory list and log a warning with `console.warn`.
    - _Requirements: 5.3_

  - [ ] 4.2 Write property test that pending survives restart
    - **Property 4: Pending survives restart**
    - Generate random pending lists, save them, close and reopen the store (using the fake IndexedDB from `test-setup.ts`), and check the restored list is identical. Then apply a confirmation covering every clock and check all records clear.
    - **Validates: Requirements 5.3**
    - File: `packages/core/src/sync/pending-store.test.ts`

  - [ ] 4.3 Write unit tests for the pending store fallback
    - Simulate unavailable IndexedDB and check the in-memory fallback works and a warning is logged.
    - _Requirements: 5.3_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Run `pnpm typecheck` and `pnpm test` in `packages/core`.

- [ ] 6. Implement the connection wrapper
  - [ ] 6.1 Implement `connect.ts`
    - Create the `YProvider` from `y-partyserver/provider` for the doc, with room name = space ID and the configured `host`, BroadcastChannel cross-tab sync left on. This is the only file that imports the provider.
    - Map provider events to `'offline' | 'connecting' | 'syncing' | 'synced'`; expose `onStatusChange`, `connect()` and `disconnect()`/`destroy()`.
    - Reconnect with backoff is delegated to the provider; the doc stays fully usable while disconnected.
    - Implement the `confirm` round trip: send the custom `confirm` message, parse the base64 reply into a state vector (`Y.decodeStateVector`), and call a `onConfirm(stateVector)` callback. Ignore malformed replies and keep records pending.
    - Trigger confirmation (debounced about 300 ms) after a local change while connected, on reconnect, and after the initial sync.
    - Keep the transport behind a small interface (`SyncTransport`) so tests can inject a fake room.
    - Before writing code, read node_modules/y-partyserver/README.md and its type definitions, and use the exact method names for custom messages, onLoad/onSave and callbackOptions
    - _Requirements: 1.1, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 4.1, 5.2_

  - [ ] 6.2 Write unit tests for status mapping and confirmation parsing
    - Test the event-to-status mapping, that a malformed reply is ignored, and that `destroy()` stops further confirmations and releases resources.
    - File: `packages/core/src/sync/connect.test.ts`
    - _Requirements: 1.3, 1.4, 4.1_

- [ ] 7. Integrate sync into `openSpace`
  - [ ] 7.1 Extend `openSpace` options and the `Space` interface
    - Add optional `sync?: { host: string }` to `openSpace`. Without it, no provider is created, `status` stays `'offline'` and behaviour is unchanged.
    - Add to `Space`: `readonly status`, `readonly pendingCount`, and `recordStatus(collection, id): 'local' | 'synced'`.
    - Allow an internal transport override (for tests only) without exposing it in the public API docs.
    - When `sync` is given, validate the id with isValidSpaceId and throw a clear error if invalid
    - _Requirements: 1.1, 1.2, 4.1, 4.2, 5.4_

  - [ ] 7.2 Wire the tracker, store and provider
    - On open, load the pending list from `pending-store`, create the tracker, attach `trackLocalChanges`, and call `connect.ts` when a host is given.
    - On a confirmation, call `tracker.confirm(...)`, persist the list, mark the snapshot stale and notify subscribers.
    - Mark the snapshot stale and notify subscribers whenever status, pending count or any record status changes (same pattern as `persisted`).
    - Make `applyUpdate` and provider-applied updates use a distinct origin so they never become pending.
    - In `close()`, destroy the provider, unsubscribe the tracker and close the pending store.
    - Never block `openSpace` on the network.
    - _Requirements: 1.3, 1.4, 2.4, 4.2, 4.3, 5.1, 5.2, 5.3, 5.5_

  - [ ] 7.3 Export the sync API from `packages/core/src/index.ts`
    - Export the new types (`SyncStatus`, `RecordSyncStatus`, `SyncOptions`) and `generateSpaceId`. Do not export internal modules.
    - _Requirements: 4.1, 4.2, 5.4, 1.1_

  - [ ] 7.4 Write unit tests for `openSpace` sync behaviour
    - Without a sync host, status is `'offline'` and everything works as before. With a fake transport, check status transitions, `pendingCount`, `recordStatus`, a new snapshot reference and a subscriber call on each change, and that `close()` disconnects.
    - Extend `packages/core/src/space/open-space.test.ts` or add `open-space-sync.test.ts`.
    - _Requirements: 1.2, 1.4, 4.1, 4.2, 4.3, 5.4_

- [ ] 8. Convergence testing with a fake room
  - [ ] 8.1 Build the fake in-memory room test helper
    - Create `packages/core/src/sync/fake-room.ts` (test-only, not exported from `index.ts`): a Y.Doc plus a message queue that can drop, delay, reorder and duplicate deliveries between disconnects, and that answers `confirm` with its state vector.
    - Implement it as a `SyncTransport` for `connect.ts`.
    - _Requirements: 2.1, 2.2, 5.2_

  - [ ] 8.2 Write property test for offline-then-sync convergence
    - **Property 1: Offline then sync converges**
    - Generate random edits (values, counters, text) on 2–3 spaces while disconnected, then random sequences of disconnects and reconnects with reordered and duplicated deliveries. Check all copies and the room end with identical snapshots.
    - **Validates: Requirements 2.1, 2.2**
    - File: `packages/core/src/sync/convergence.test.ts`

- [ ] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Run `pnpm typecheck` and `pnpm test` in `packages/core`.

- [ ] 10. Implement the sync server
  - [ ] 10.1 Scaffold `server/`
    - Create `server/package.json` (private, workspace member, with `typecheck` and `test` scripts), `tsconfig.json` extending `tsconfig.base.json` in strict mode, `vitest.config.ts`, and `wrangler.jsonc` declaring the `RevenantRoom` Durable Object binding and migration. Add `server` to `pnpm-workspace.yaml` if it is not already covered.
    - Add dependencies `y-partyserver`, `yjs`, `partyserver`, and dev dependencies `wrangler` and `@cloudflare/workers-types`. Why: `y-partyserver` provides `YServer` (document load/save hooks, Yjs protocol); `partyserver` is its required base; `wrangler` and the types are needed to build and typecheck a Worker. Note this in the commit message. No secrets in the repo; configuration comes from environment variables or wrangler vars.
    - _Requirements: 3.1, 6.1_

  - [ ] 10.2 Implement room-name validation and message size cap
    - Create `server/src/limits.ts` with `isValidRoomName(name)` (16–64 characters, `[A-Za-z0-9_-]`) and `isMessageTooLarge(size, max)`. Read the maximum size from an environment variable with a sensible default.
    - _Requirements: 6.1, 6.2_

  - [ ] 10.3 Write unit tests for validation and size cap
    - Test boundary lengths 15/16/64/65, invalid characters, and the size limit at, below and above the cap.
    - File: `server/src/limits.test.ts`
    - _Requirements: 6.1, 6.2_

  - [ ] 10.4 Implement `RevenantRoom` and the Worker entry
    - Create `server/src/room.ts` exporting `RevenantRoom extends YServer`. `onLoad` reads the stored document from Durable Object storage; `onSave` writes it; use `callbackOptions` debounce so saves happen periodically while editing.
    - Handle the custom `confirm` message by replying with `Y.encodeStateVector(this.document)` encoded as base64. Implement the encoding as a small pure helper, shared in shape with the client parser.
    - Reject connections with an invalid room name and messages above the size cap, before they reach the document.
    - Create `server/src/index.ts` as the Worker entry using `routePartykitRequest`, exporting `RevenantRoom`.
    - Durable Object storage limits value size (128 KiB per key on the key-value API). Save the document in chunks (or use SQLite-backed storage if the binding uses it) and test a document larger than 128 KiB round-trips through onSave/onLoad
    - Before writing code, read node_modules/y-partyserver/README.md and its type definitions, and use the exact method names for custom messages, onLoad/onSave and callbackOptions
    - _Requirements: 3.1, 3.2, 3.3, 2.1, 6.1, 6.2, 5.2_

  - [ ] 10.5 Write unit tests for the confirm reply and storage
    - Test with a fake storage object: `onLoad` restores a saved document, `onSave` persists it, and the `confirm` reply decodes to the room document's state vector after updates are applied.
    - File: `server/src/room.test.ts`
    - _Requirements: 3.1, 3.2, 3.3, 5.2_

- [ ] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Run `pnpm typecheck` and `pnpm test` in `packages/core` and `server`.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Property-based tests are strongly recommended because the steering rules require convergence proofs for anything that merges.
- Each task references specific requirements for traceability.
- Property tests validate Properties 1–4 from the design. Unit tests validate examples and edge cases.
- The manual end-to-end checks from the design (`wrangler dev` with two browsers, then the deployed Worker with two phones in airplane mode) are not coding tasks and are not listed here.
- Apps are not touched by this spec; they only use the new `openSpace` options and `Space` members.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1", "10.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "3.5", "4.3", "10.2"] },
    { "id": 3, "tasks": ["3.3", "3.4", "4.2", "10.3", "10.4"] },
    { "id": 4, "tasks": ["5", "10.5"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["6.2", "7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["7.3", "8.1"] },
    { "id": 9, "tasks": ["7.4", "8.2"] },
    { "id": 10, "tasks": ["9"] },
    { "id": 11, "tasks": ["11"] }
  ]
}
```
