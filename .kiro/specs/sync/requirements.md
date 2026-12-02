# Requirements Document

## Introduction
The sync layer lets every copy of a space exchange changes through a server when a connection is available, while the app keeps working fully offline. It reports connection status for the space and a sync status for every record, so users always know whether their work is only on this phone or safely on the server. The server runs on Cloudflare Workers with Durable Objects using y-partyserver.

## Glossary
- **Room:** the server-side copy of one space; one Durable Object per space ID.
- **Pending record:** a record with local changes the server has not yet confirmed.
- **Clock:** the number of changes a Yjs client has made; together with the client ID it identifies a change.
- **Server state vector:** the server's summary of how many changes it holds from each client.
- **Confirmation:** the server's reply to a client's request for its state vector.

## Requirements

### 1. Connecting
**User story:** As a developer, I want to turn on sync with one option, so that apps don't deal with networking.
1. WHEN a space is opened with a sync host, THE SYSTEM SHALL connect the space to the room named by the space ID.
2. WHEN a space is opened without a sync host, THE SYSTEM SHALL work fully offline as before.
3. WHEN the connection drops, THE SYSTEM SHALL keep all reads and writes working locally and reconnect automatically with backoff.
4. WHEN the space is closed, THE SYSTEM SHALL disconnect and release network resources.

### 2. Exchanging changes
**User story:** As a user, I want my offline changes to reach other devices when I'm back online.
1. WHEN connected, THE SYSTEM SHALL send local changes to the room and apply changes from the room.
2. WHEN reconnecting after being offline, THE SYSTEM SHALL exchange only the changes each side is missing.
3. WHEN the same space is open in two tabs on one device, THE SYSTEM SHALL share changes between the tabs without a server round trip.
4. THE SYSTEM SHALL never send changes received from the room back to the room.

### 3. Server storage
**User story:** As a user, I want data on the server to survive when every device is offline.
1. WHEN all clients leave a room, THE SYSTEM SHALL keep the room's document in Durable Object storage.
2. WHEN a client joins a room, THE SYSTEM SHALL load the stored document before syncing.
3. THE SYSTEM SHALL save the document periodically while it is being edited.

### 4. Connection status
**User story:** As a user, I want to see whether I'm offline, connecting, syncing or up to date.
1. THE SYSTEM SHALL expose a space status of `offline`, `connecting`, `syncing` or `synced`.
2. THE SYSTEM SHALL expose the number of pending records.
3. WHEN the status or pending count changes, THE SYSTEM SHALL notify subscribers and return a new snapshot.

### 5. Per-record sync status
**User story:** As a user, I want each record to show whether it is saved only on this phone or synced.
1. WHEN a local change touches a record, THE SYSTEM SHALL mark that record pending with the client ID and clock of the change.
2. WHEN the server confirms it holds a client's changes up to a clock, THE SYSTEM SHALL mark records whose pending changes are covered as synced.
3. THE SYSTEM SHALL keep the pending list on the device, so pending records survive app restarts and still clear after a later confirmation.
4. THE SYSTEM SHALL expose each record's status as `local` or `synced`.
5. WHEN changes arrive from the room or another tab, THE SYSTEM SHALL NOT mark records pending.

### 6. Safety
**User story:** As the project owner, I want the demo to be honest about security.
1. THE SYSTEM SHALL accept only space IDs of 16–64 URL-safe characters on the server.
2. THE SYSTEM SHALL reject messages to the server larger than a configured limit.