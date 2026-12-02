# Design Document

## Overview
`apps/stock-book`: Vite + React + TypeScript + Tailwind, built as a PWA with vite-plugin-pwa. It imports only `@revenant/core` (workspace package). The sync host comes from `VITE_SYNC_HOST` (default `revenant-sync.thearinze.workers.dev`).

## Architecture
- `src/schema.ts`: the app's schema (below). The only place merge rules are declared.
- `src/space/`: opening the shop (`openSpace` with `sync`), remembering the current shop ID in localStorage, reading the join link (`#shop=<id>`).
- `src/hooks/useSpace.ts`: a small hook using React's `useSyncExternalStore(space.subscribe, space.getSnapshot)`. It lives in the app; core stays React-free.
- `src/features/`: feature folders: `setup/`, `products/`, `sales/`, `status/`.
- Deployed as static files to Cloudflare Pages (`wrangler pages deploy dist`).
- New dependencies: `vite-plugin-pwa` (service worker and manifest), `qrcode` (QR code for the join link). Both small and widely used.

## Data Models
```ts
const schema = defineSchema({
  products: collection(
    {
      name: value<string>(),
      unit: value<string>(),
      priceKobo: value<number>(),
      lowStockAt: value<number>(),
      stock: counter(),
      notes: text(),
    },
    { key: (p) => p.name },
  ),
  sales: collection({
    productId: value<string>(),
    quantity: value<number>(),
    priceKobo: value<number>(),
    productName: value<string>(), // snapshot at sale time, for display
    soldAt: value<number>(), // informational only, never used for merging
  }),
});
```
- A sale writes a `sales` record and decrements `products.stock` in the same tick.
- Today's total = sum of `quantity × priceKobo` for sales whose `soldAt` is today (device local time). Derived, never stored.
- Money is always whole kobo; display converts to naira (₦1,250.00).

## Components and Interfaces
- **Status bar** (always visible): status dot and word, pending count ("3 waiting to sync"), and the persisted warning if storage isn't durable.
- **Products screen:** search box doubling as the add box with duplicate suggestions; list with stock, unit, price, low-stock and "check stock" badges, and a sync badge per row.
- **Product sheet:** sell (quantity stepper), restock, edit fields, notes, delete.
- **Sales screen:** today's total and count, recent sales with sync badges.
- **Share screen:** join link, QR code, copy button, demo warning.

## Error Handling
- Invalid join link: explain and offer to start or join again.
- Sync errors never block the UI; the status bar shows offline/connecting.
- Quantities and prices are validated as whole numbers before calling core.

## Correctness Properties

### Property 1: Stock adds up across offline phones
*For any* restocks and sales made on two phones while offline, after syncing both phones SHALL show the same stock, equal to all restocks minus all quantities sold.
**Validates: Requirements 3.1, 3.2, 2.3**

### Property 2: One product per name
*For any* product names that normalise to the same key, added on any phones, the shop SHALL contain exactly one product for them after syncing.
**Validates: Requirements 2.2, 2.3**

### Property 3: Today's total is derived and exact
*For any* set of sales, today's total SHALL equal the sum of quantity × priceKobo of today's sales, in whole kobo, on every phone after syncing.
**Validates: Requirements 3.5**

### Property 4: Money never loses a kobo
*For any* whole-kobo amount, formatting to naira and parsing back SHALL return the same amount.
**Validates: Requirements 2.1, 3.2**

### Property 5: Overselling is recorded, never lost
*For any* sales that take stock below zero (for example two offline phones selling the last bag), every sale SHALL be kept and the product SHALL be marked "check stock".
**Validates: Requirements 3.3**

## Testing Strategy
- Property-based tests (fast-check) for Properties 3 and 4, and unit tests for money formatting, join-link parsing and the duplicate-suggestion logic.
- Integration property test with two or three spaces and the fake room (imported by relative path in tests only) for Properties 1, 2 and 5: random offline sells and restocks on each phone, then sync; stock, product count, sales and today's total must match on every phone.
- Manual: Lighthouse PWA check; two phones in airplane mode on the deployed app.