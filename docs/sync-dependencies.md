# Sync dependencies

## y-partyserver (packages/core)

`y-partyserver` is the official Cloudflare client/server library for Yjs over Durable Objects. It provides the WebSocket provider, reconnect with backoff, the Yjs sync protocol and custom-message support, so Revenant does not write and maintain its own sync protocol.

Core imports only the client provider (`y-partyserver/provider`), and only from `packages/core/src/sync/connect.ts`. The rest of core and all apps stay unaware of Cloudflare.
