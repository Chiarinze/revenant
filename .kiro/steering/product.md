---
inclusion: always
---
# Product: Revenant

## What it is
Revenant is an open-source skeleton for building offline-first web apps. Data lives on the device, the app works fully without network, and changes sync between devices when the connection returns. Edits made offline on different devices merge automatically with no lost changes, using CRDTs.

## Who it's for
- Developers building apps for places with unreliable or expensive internet, such as much of Nigeria and Africa.
- The people who use those apps: market traders, community health workers and field staff.

## Core promises
1. Works offline: the app opens, reads and writes with no network.
2. Never loses an edit: concurrent offline changes always merge, and every device ends up with the same data.
3. Honest sync status: every record shows whether it is saved only on this device or synced to the server, and the space shows whether it is offline, connecting, syncing or synced.
4. Declared merge rules: developers declare how each field merges (counter, single value, collaborative text, add-only list), and the skeleton handles storage, sync and merging.

## Demo apps (separate folders, same skeleton)
- Stock book (apps/stock-book): stock and sales for a shop or supermarket where several sales attendants each record sales on their own device/register, all drawing from the same stock.
- Health visit log (apps/health-log): community health workers record home visits, notes and follow-ups offline. The data is sensitive.

## Principles
- Store what happened, calculate everything else. Totals and counts are derived, never stored.
- The UI only reads and writes local data. The network is never in the way.
- The server relays and backs up changes. It never decides what is true.
- Fast and light on cheap Android phones and slow networks.
- Privacy first: collect the minimum health data, no analytics, no third-party trackers.
- Demo only: anyone with a space ID can join it, so space IDs are long random codes. Not for real patient data; accounts and encryption are future work.

## Context
Built solo for the Kiroween 2026 hackathon (Skeleton Crew category). Deadline 4 Dec 2026, 2:00 PM PT. Build the full scope: core, sync with per-record status, and both demo apps, finished and polished.