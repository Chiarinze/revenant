# Implementation Plan: Stock Book

## Overview

Build `apps/stock-book` (Vite + React + TypeScript strict + Tailwind, PWA) in small steps. Pure logic (money, join links, duplicate suggestions, today's total) comes first with tests. Then the schema, the shop and hook plumbing, the stock actions, and the screens. The app imports only `@revenant/core` and contains no merge logic.

Dependency decisions (stated before adding, per workspace rules):
- `vite-plugin-pwa`: generates the web manifest and the service worker that precaches the app shell, so the app installs and loads offline after the first visit. Writing a service worker by hand is error-prone. Dev dependency, well maintained.
- `qrcode`: draws the QR code for the join link so a second phone can join by scanning. Small, widely used, no runtime dependencies beyond itself.
- Other packages (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `vitest`, `fast-check`, `typescript`) come from the tech stack and are not new choices.

Every task is done only when `pnpm typecheck` and `pnpm test` pass in `apps/stock-book` (and in `packages/core` if it was touched). Edit files only with the file-editing tools.

## Tasks

- [x] 1. Scaffold the app
  - [x] 1.1 Create the `apps/stock-book` package
    - Add `package.json` (name `@revenant/stock-book`, scripts `dev`, `build`, `typecheck`, `test`; dependency `@revenant/core: workspace:*`), `tsconfig.json` extending `tsconfig.base.json` in strict mode, `vite.config.ts`, `vitest.config.ts` (jsdom or node per test needs, fake-indexeddb setup like core), `index.html`, `src/main.tsx`, `src/App.tsx` placeholder
    - Set up Tailwind CSS with mobile-first defaults (360 px wide, large touch targets)
    - Add `.env.example` with `VITE_SYNC_HOST` (default `revenant-sync.thearinze.workers.dev` used in code when unset); no secrets in the repo
    - Add one smoke test so `pnpm test` runs
    - _Requirements: 5.3_

  - [x] 1.2 Add `vite-plugin-pwa` and configure the PWA
    - Reason: manifest and service worker generation for install and offline use (see Overview)
    - Configure the manifest (name, icons, theme colour, `display: standalone`) and precache the app shell
    - Add the app icons under `public/`
    - _Requirements: 5.1_

- [x] 2. Schema and pure logic
  - [x] 2.1 Declare the schema in `src/schema.ts`
    - `products` (collection keyed by `name`; `name`, `unit`, `priceKobo`, `lowStockAt` as `value`, `stock` as `counter`, `notes` as `text`) and `sales` (`productId`, `quantity`, `priceKobo`, `productName`, `soldAt` as `value`) exactly as in the design
    - Use only the `@revenant/core` public API
    - Add a unit test that the schema defines both collections and the field kinds
    - _Requirements: 2.1, 2.3, 3.1, 3.2_

  - [x] 2.2 Implement money helpers in `src/features/sales/money.ts`
    - `formatNaira(kobo)` (for example `₦1,250.00`) and `parseNaira(text)` returning whole kobo or an error result, with no floating-point rounding loss
    - Validators for whole-number quantities and prices
    - Unit tests for formatting, parsing, and rejected input
    - _Requirements: 2.1, 3.1, 3.2_

  - [x] 2.3 Write property test for money round trip
    - **Property 4: Money never loses a kobo**
    - **Validates: Requirements 2.1, 3.2**

  - [x] 2.4 Implement join-link helpers in `src/space/join-link.ts`
    - `buildJoinLink(origin, spaceId)` producing `#shop=<id>` links and `parseJoinLink(urlOrText)` that accepts a full link, a bare hash, or a bare space ID, and rejects invalid input with a reason
    - Unit tests for valid, invalid and malformed links
    - _Requirements: 1.3, 1.4_

  - [x] 2.5 Implement duplicate suggestions in `src/features/products/suggest.ts`
    - `suggestProducts(typed, products)` returns products whose names normalise to the same key or contain the typed text, with exact-key matches first
    - Reuse the name normalisation exposed by core if available; do not write a second normaliser or any merge logic
    - Unit tests for case, spacing, partial matches and empty input
    - Export the natural-key normaliser from packages/core's public API (index.ts) as `normalizeKey(name): string`, reusing naturalKeyId's logic with a test; core typecheck and tests must pass
    - _Requirements: 2.2_

  - [x] 2.6 Implement derived sales figures in `src/features/sales/totals.ts`
    - `todayTotals(sales, now)` returns `{ totalKobo, count }` for sales whose `soldAt` falls on the device's local day; `soldAt` is used only for display grouping, never for merging
    - `isLowStock(product)` (stock at or below `lowStockAt`, default 3) and `needsStockCheck(product)` (stock below zero)
    - Unit tests for day boundaries, empty lists, low stock and negative stock
    - _Requirements: 3.3, 3.4, 3.5_

  - [x] 2.7 Write property test for today's total
    - **Property 3: Today's total is derived and exact**
    - Random sales lists, shuffled and duplicated into different orders, must give the same whole-kobo total and count
    - **Validates: Requirements 3.5**

- [x] 3. Shop and data plumbing
  - [x] 3.1 Implement shop storage and opening in `src/space/`
    - `shop-store.ts`: remember the current space ID in localStorage (get, set, clear)
    - `open-shop.ts`: call `openSpace` with the schema and `sync` options using `VITE_SYNC_HOST`; start a new shop with `generateSpaceId`; join from a parsed link
    - Unit tests for the store and for starting and joining (using core's in-memory test setup)
    - _Requirements: 1.1, 1.2, 1.4_

  - [x] 3.2 Implement the `useSpace` hook in `src/hooks/useSpace.ts`
    - Wrap `useSyncExternalStore(space.subscribe, space.getSnapshot)`; no React code goes into core
    - Add typed selectors for products, sales, space status, per-record sync status and the pending count
    - Unit test with a rendered hook that re-renders on a local write
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 3.3 Implement stock actions in `src/features/sales/actions.ts`
    - `addProduct`, `editProduct`, `deleteProduct`, `restock(productId, qty)`, and `sellProduct(productId, qty)` which writes a `sales` record with the price at that time and decrements `stock` in the same tick
    - Validate whole numbers before calling core; selling past zero is allowed and recorded
    - Unit tests for each action, including overselling
    - sellProduct also stores productName on the sale (snapshot like priceKobo), so sales of later-deleted products still display correctly
    - _Requirements: 2.1, 2.4, 2.5, 3.1, 3.2, 3.3_

  - [x] 3.4 Write integration property test for stock convergence
    - **Property 1: Stock adds up across offline phones**
    - Two or three spaces joined through core's fake room (`packages/core/src/sync/fake-room.ts`, imported by relative path in tests only); random offline restocks and sales per phone, then sync; stock equals restocks minus quantities sold on every phone
    - **Validates: Requirements 3.1, 3.2, 2.3**

  - [x] 3.5 Write integration property test for one product per name
    - **Property 2: One product per name**
    - Random name variants that normalise to the same key, added on different phones, then synced: exactly one product on every phone
    - **Validates: Requirements 2.2, 2.3**

  - [x] 3.6 Write integration property test for overselling
    - **Property 5: Overselling is recorded, never lost**
    - Random offline sales that take stock below zero on separate phones; after sync every sale is kept and `needsStockCheck` is true
    - **Validates: Requirements 3.3**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Screens
  - [x] 5.1 Build the setup screen in `src/features/setup/`
    - "Start a new shop" and "Join a shop" (paste a link); open the saved shop immediately on launch, offline included; handle `#shop=<id>` on load
    - Show a clear message for an invalid join link with options to start or join again
    - Component tests for each path
    - _Requirements: 1.1, 1.2, 1.4_

  - [x] 5.2 Build the status bar in `src/features/status/`
    - Always visible: status dot and word (offline, connecting, syncing, synced), "N waiting to sync", and a warning when storage is not durable
    - A small `SyncBadge` component ("on this phone" or "synced") reused by rows
    - Component tests for each status and for the pending count
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 5.3 Build the products screen in `src/features/products/`
    - Search box that doubles as the add box with duplicate suggestions; list with stock, unit, price, low-stock and "check stock" badges, and a sync badge per row
    - Large touch targets at 360 px
    - Component tests for adding, suggestions and badges
    - _Requirements: 2.1, 2.2, 2.3, 3.3, 3.4, 4.2_

  - [x] 5.4 Build the product sheet in `src/features/products/`
    - Sell (quantity stepper), restock, edit unit, price, low-stock level and notes, fix the name, delete with confirmation
    - Wire to the actions from 3.3; show validation errors inline
    - Component tests for sell, restock, edit and delete
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.3_

  - [x] 5.5 Build the sales screen in `src/features/sales/`
    - Today's total in naira and number of sales from `todayTotals`; recent sales list with sync badges
    - Component tests with sample sales
    - _Requirements: 3.5, 4.2_

  - [x] 5.6 Add `qrcode` and build the share screen in `src/features/setup/`
    - Reason: renders the join link as a QR code so another phone can scan to join (see Overview)
    - Show the join link, QR code, a copy button, and the demo warning that anyone with the link can see the shop's data
    - Component tests for link content and the warning text
    - _Requirements: 1.3, 6.1_

- [x] 6. Wiring, install prompt and offline
  - [x] 6.1 Wire the app shell in `src/App.tsx`
    - Route between setup, products, sales and share with simple state (no router dependency); status bar on every screen; tab navigation sized for thumbs
    - Component test that the shell opens an existing shop without network
    - _Requirements: 1.2, 4.3, 5.3_

  - [x] 6.2 Implement the install prompt in `src/features/install/`
    - Capture `beforeinstallprompt`, show an install button with a short explanation that installing keeps data safer on the phone
    - Use space.persisted from core (do not call navigator.storage.persist again); show the "installing keeps data safer" message while it is false
    - _Requirements: 5.2_

  - [x] 6.3 Verify the production build
    - Add a build step check: `pnpm --filter @revenant/stock-book build` succeeds and `dist/` contains the manifest and service worker (test that reads the build output or config)
    - Add a `deploy` script: `wrangler pages deploy dist --project-name revenant-stock-book`
    - _Requirements: 5.1_

- [x] 7. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but Properties 1 to 5 are the main evidence for the app's guarantees, so skipping them is not recommended.
- Property tests for convergence (Properties 1, 2, 5) need `pnpm test` in `apps/stock-book`; if core changes, run `pnpm typecheck` and `pnpm test` there too.
- Manual checks from the design (Lighthouse PWA audit, two phones in airplane mode on the deployed app) are not coding tasks and are not listed here.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.2", "2.4", "2.5", "2.6"] },
    { "id": 2, "tasks": ["2.3", "2.7", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3"] },
    { "id": 4, "tasks": ["3.4", "3.5", "3.6"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1", "5.2"] },
    { "id": 7, "tasks": ["5.3", "5.5", "5.6"] },
    { "id": 8, "tasks": ["5.4"] },
    { "id": 9, "tasks": ["6.1"] },
    { "id": 10, "tasks": ["6.2", "6.3"] },
    { "id": 11, "tasks": ["7"] }
  ]
}
```
