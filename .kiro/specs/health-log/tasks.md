# Implementation Plan: Health Log

## Overview

Build `apps/health-log` (Vite + React + TypeScript strict + Tailwind, PWA) in small steps, following the structure of `apps/stock-book`. Pure logic (vitals, duplicate matching, referral status, follow-ups due, timeline order, join links, text edits) comes first with tests. Then the schema, team and hook plumbing, the actions, and the multi-phone property tests for Properties 1, 2, 3, 6, 7 and 8. Screens and wiring come last. The app imports only `@revenant/core` and contains no merge logic. Apps must not import from each other, so small stock-book pieces (status bar, sync badge, QR code, install line, join-link helpers, `changedMiddle` text edit, `test-support/phones.ts`) are copied into `apps/health-log` and adapted.

Dependency decisions (stated before adding, per workspace rules):
- `vite-plugin-pwa`: generates the web manifest and the service worker that precaches the app shell, so the app installs and loads offline after the first visit. Same choice as the stock book. Dev dependency.
- `qrcode`: draws the QR code for the join link so a second phone can join by scanning. Same choice as the stock book.
- Other packages (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `vitest`, `fast-check`, `typescript`, Testing Library, jsdom) come from the tech stack and the stock book setup and are not new choices.

Every task is done only when `pnpm typecheck` and `pnpm test` pass in `apps/health-log` (and in `packages/core` if it was touched). Edit files only with the file-editing tools. "Today" is the phone's local calendar date, built from `getFullYear`, `getMonth` and `getDate`, never from `toISOString()` (which gives the UTC date, and that is yesterday in Lagos between 00:00 and 01:00). It lives in one helper, `src/lib/today.ts`, and every screen, action and helper that needs today's date takes it from there. Patients, allergies, visits and referrals are never removed; "fact" fields (`errorBy`, `errorReason`, `acknowledgedBy`, `cancelledBy`, `cancelReason`, `referralId`) are only written from `null` to a value.

## Tasks

- [ ] 1. Scaffold the app
  - [ ] 1.1 Create the `apps/health-log` package
    - Add `package.json` (name `@revenant/health-log`, scripts `dev`, `build`, `typecheck`, `test`; dependency `@revenant/core: workspace:*`), listing the dependencies by editing `package.json` with the file-editing tools (same versions as `apps/stock-book/package.json`), then run `pnpm install --offline` (the packages are already in the local pnpm store from the stock book). If the offline install fails, stop and tell the user the exact command to run themselves; do not work around it. Add `tsconfig.json` extending `tsconfig.base.json` in strict mode, `vite.config.ts`, `vitest.config.ts` (jsdom or node per test needs, fake-indexeddb setup as in stock-book), `index.html`, `src/main.tsx`, `src/App.tsx` placeholder
    - Set up Tailwind CSS with mobile-first defaults (360 px wide, tap targets of at least 48 px)
    - Add `.env.example` with `VITE_SYNC_HOST` (code defaults to `revenant-sync.thearinze.workers.dev` when unset); no secrets in the repo
    - Add one smoke test so `pnpm test` runs
    - _Requirements: 2.4, 11.3_

  - [ ] 1.2 Configure the PWA with `vite-plugin-pwa`
    - Reason: manifest and service worker generation for install and offline use (see Overview)
    - Add `pwa-config.ts` and wire it into `vite.config.ts`: name, short name, icons, theme colour, `display: standalone`, precache of the app shell
    - Add app icons (`icon.svg`, `icon-maskable.svg`) under `public/`
    - Add `pwa-config.test.ts` checking the manifest fields
    - _Requirements: 11.1, 11.2_

- [ ] 2. Schema and pure logic
  - [ ] 2.1 Declare the schema in `src/schema.ts`
    - `team`, `patients`, `allergies`, `visits` and `referrals` exactly as in the design, using only the `@revenant/core` public API (`defineSchema`, `collection`, `value`, `text`); optional values stored as `null`; `visits.notes` as `text`; no counters
    - `team` uses the constant natural key `"team"`; the other collections have no natural key (random IDs)
    - Unit test that the schema defines all five collections and the field kinds
    - _Requirements: 3.2, 4.2, 5.2, 5.4, 7.1_

  - [ ] 2.2 Implement vitals helpers in `src/features/visits/vitals.ts`
    - `parseTenths(text)` by string parsing only (never floating-point multiplication), returning whole tenths or an error; `formatTenths(n)`
    - `validateVitals(v)` enforcing temperature 30.0–45.0 °C, systolic 50–260, diastolic 30–160, pulse 20–250, weight 0.5–300.0 kg, and diastolic lower than systolic, with a message naming the value to check
    - `abnormalVitals(v)` flagging temperature 38.0 or higher, systolic 140 or higher, diastolic 90 or higher, pulse above 100
    - Unit tests for boundaries (30.0 and 45.0 accepted, 29.9 and 45.1 refused; 38.0 highlighted, 37.9 not), bad input such as `"37.55"`, `"abc"` and empty
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [ ] 2.3 Write property test for vitals
    - **Property 4: Vitals are exact**
    - `parseTenths(formatTenths(n)) === n` for every integer in range; decimal strings with one decimal place parse exactly; `validateVitals` accepts exactly the in-range readings with diastolic lower than systolic
    - **Validates: Requirements 6.2, 6.3**

  - [ ] 2.4 Implement patient matching in `src/features/patients/match.ts`
    - `patientMatchKey(fullName, village)` using core's `normalizeKey` for both parts; `findPossibleDuplicates(patients)` returning the IDs whose key is shared by two or more patients; `searchPatients(patients, query)` matching the normalised query as a substring of the normalised name or village
    - Also add age helpers in `src/features/patients/age.ts`: `estimatedBirthYear(ageYears, today)` and `formatAge(patient, today)` (shows "about N" when the age is estimated); `today` comes from `src/lib/today.ts` (created in task 2.6) and is passed in as a parameter
    - Unit tests for case, spacing, accents, empty query, and three-way duplicates
    - _Requirements: 3.3, 3.4, 3.5, 3.6_

  - [ ] 2.5 Implement referral status and ordering in `src/features/referrals/`
    - `status.ts`: `referralStatus(referral, visits)` with the order arrived, cancelled, acknowledged, open as in the design (visits entered in error do not count as arrival), and `statusRank`
    - `order.ts`: open and acknowledged first, urgent before routine, then `referredOn` ascending, then ID with plain `<`
    - Unit tests for each status, a cancelled referral that later arrives, an arrival visit marked in error, and ordering ties
    - _Requirements: 7.2, 7.5, 7.6_

  - [ ] 2.6 Implement follow-ups due in `src/features/followups/due.ts`
    - `followUpsDue(patients, visits, today)` per the design: latest visit not entered in error (latest `visitDate`, ties by visit ID with plain `<`), due when `followUpOn` is not null and `<= today`; returns `{ patientId, followUpOn, daysOverdue }` sorted by most overdue, then patient ID
    - Date arithmetic on `YYYY-MM-DD` strings without time zone or clock dependence (`today` is a parameter)
    - Create `src/lib/today.ts` exporting `today(now = new Date())`, which returns the phone's local calendar date as `YYYY-MM-DD` built from `getFullYear`, `getMonth` and `getDate`, never `toISOString()` (the UTC date is yesterday in Lagos between 00:00 and 01:00)
    - Add `src/lib/today.test.ts` using a fixed time of 00:30 at UTC+1 (for example by setting `process.env.TZ` to `Africa/Lagos` or `Etc/GMT-1` in the test and using `new Date(2026, 5, 15, 0, 30)`) and expecting the local date, not the UTC date
    - Unit tests for same-date ties, entered-in-error latest visit, a newer visit with no follow-up, and a newer visit with a follow-up of today
    - _Requirements: 9.2, 9.3, 9.4_

  - [ ] 2.7 Write property test for follow-ups due
    - **Property 5: Follow-ups due match the rule**
    - Random patients and visits (including entered-in-error and same-date visits) compared with a straightforward reference implementation; adding a newer visit without a follow-up date removes the patient
    - **Validates: Requirements 9.2, 9.4**

  - [ ] 2.8 Implement timeline ordering in `src/features/timeline/order.ts`
    - Visits sorted by `visitDate` descending, then visit ID ascending with plain `<` (never `localeCompare`), and a helper to group visits by patient
    - Unit tests for same-date ordering and input-order independence
    - _Requirements: 8.1, 8.3_

  - [ ] 2.9 Implement join-link helpers in `src/space/join-link.ts`
    - `buildJoinLink(origin, spaceId)` producing `#team=<id>` links and `parseJoinLink(urlOrText)` accepting a full link, a bare hash or a bare space ID, validating with core's `isValidSpaceId` and rejecting invalid input with a reason
    - Unit tests for valid, invalid and malformed links
    - _Requirements: 1.3, 1.4, 1.5_

  - [ ] 2.10 Copy and adapt the text edit helper in `src/features/visits/text-edit.ts`
    - Port `changedMiddle` from `apps/stock-book/src/features/sales/text-edit.ts` so notes edits are sent to core as a minimal insert/delete, not a full replace
    - Port its unit tests
    - _Requirements: 5.4_

- [ ] 3. Team and data plumbing, actions
  - [ ] 3.1 Implement team storage and opening in `src/space/`
    - `team-store.ts`: remember the current space ID and this phone's worker name in localStorage (get, set, clear)
    - `open-team.ts`: call `openSpace` with the schema and `sync` options using `VITE_SYNC_HOST`; start a new team with `generateSpaceId` and write the `team` record name; join from a parsed link
    - Unit tests for the store, starting and joining (using core's in-memory test setup), and changing the worker name
    - _Requirements: 1.2, 1.4, 1.6, 1.7_

  - [ ] 3.2 Implement the `useSpace` hook in `src/hooks/useSpace.ts`
    - Wrap `useSyncExternalStore(space.subscribe, space.getSnapshot)`; no React code in core
    - Typed selectors for patients, allergies, visits, referrals, space status, per-record sync status, pending count and `persisted`
    - Unit test with a rendered hook that re-renders on a local write
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

  - [ ] 3.3 Add the multi-phone test helper in `src/test-support/phones.ts`
    - Copy and adapt the stock-book helper: create two or three spaces joined through core's fake room (`packages/core/src/sync/fake-room.ts`, imported by relative path in tests only), go offline and online per phone, deliver updates in random order with duplicates, and read each phone's snapshot
    - A small self-test that two phones converge on a simple write
    - _Requirements: 4.2, 7.5_

  - [ ] 3.4 Implement patient actions in `src/features/patients/actions.ts`
    - `registerPatient(team, input)` (full name and village required, sex, birth date or estimated age, optional phone; estimated age stores a birth year and sets `ageEstimated`; random ID; never merges on name) and `editPatient(team, id, patch)`
    - Return `Result<T>`; validate first, write nothing on failure; "This record no longer exists." for a missing patient
    - Unit tests for each validation message, estimated age, optional phone, and edit
    - _Requirements: 3.1, 3.2, 3.3, 3.7_

  - [ ] 3.5 Implement allergy actions in `src/features/allergies/actions.ts`
    - `addAllergy(team, patientId, input)` (substance required; optional reaction and severity, default `unknown`) and `markAllergyInError(team, id, reason)` (reason required, refuses an allergy already in error, writes only the fact fields)
    - `editAllergy(team, id, patch)` corrects substance, reaction or severity (never fact fields); it refuses an allergy that is entered in error with a message and writes nothing
    - Add `activeAllergies(allergies, patientId)` returning those not entered in error, in a stable order
    - Unit tests for validation, entered in error, double marking, the active list, a correction, and the refusal to correct an allergy entered in error (nothing written)
    - _Requirements: 4.1, 4.3, 4.4_

  - [ ] 3.6 Implement visit actions in `src/features/visits/actions.ts`
    - `recordVisit(team, input)` (patient, place and date required; worker name recorded; vitals validated with `validateVitals` and stored as whole numbers; optional follow-up date), `editVisit(team, id, patch, notesBase?)` using `changedMiddle` for notes and never including fact fields, and `markVisitInError(team, id, reason)`
    - A notes edit that clashes with another phone's change is refused with a message and writes no fields
    - `editVisit` refuses a visit that is entered in error, including notes edits, with a message and writes nothing
    - The default visit date and any "today" comparison use `today()` from `src/lib/today.ts`, never `toISOString()`
    - Unit tests for each validation message, correction, notes edit, refusal, entered in error, refusal to correct or edit notes of a visit entered in error (nothing written), and the default date using the local date (fixed time of 00:30 at UTC+1)
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 9.1_

  - [ ] 3.7 Implement referral actions in `src/features/referrals/actions.ts`
    - `createReferral(team, input)`, `acknowledgeReferral(team, id, worker)`, `cancelReferral(team, id, reason)` (only an open referral, reason required) and `linkArrival(team, visitId, referralId)` (sets `visit.referralId`; refuses a home visit, a visit for a different patient, or a referral already arrived)
    - Fact fields are written only from `null` to a value
    - Unit tests for each action and each refusal message
    - _Requirements: 7.1, 7.3, 7.4, 7.6_

- [ ] 4. Multi-phone property tests
  - [ ] 4.1 Write integration property test for allergies
    - **Property 1: Allergies are never lost**
    - Two or three phones add random allergies to the same patient offline, then sync with random delivery order and duplicates; every phone shows exactly the union
    - **Validates: Requirements 4.2**

  - [ ] 4.2 Write integration property test for referral status
    - **Property 2: Referral status never moves backwards and does not depend on sync order**
    - Random acknowledge, cancel and arrival-link actions across phones delivered in any order; all phones show the same status, and its rank is at least that of any phone's status before sync (no linked visit entered in error)
    - **Validates: Requirements 7.5, 7.6**

  - [ ] 4.3 Write integration property test for entered in error
    - **Property 3: Entered in error is one-way**
    - Mark a visit or allergy in error on one phone while other phones make concurrent corrections; after sync the record is in error everywhere and its correction fields hold one value on every phone
    - **Validates: Requirements 4.3, 5.5**

  - [ ] 4.4 Write integration property test for same-name patients
    - **Property 6: Patients with the same name are never merged**
    - Two phones register patients with the same normalised name and village offline; after sync there is one record per registration, and each is flagged as a possible duplicate on every phone
    - **Validates: Requirements 3.2, 3.5**

  - [ ] 4.5 Write integration property test for timelines
    - **Property 7: Every phone shows the same timeline**
    - Random visits created on several phones and delivered in any order; each patient's ordered timeline is identical on every phone
    - **Validates: Requirements 8.3**

  - [ ] 4.6 Write integration property test for concurrent notes
    - **Property 8: Concurrent note edits both survive**
    - Two phones edit different parts of the same visit's notes offline through `editVisit`; after sync both edits are present on both phones
    - **Validates: Requirements 5.4**

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Screens
  - [ ] 6.1 Build the setup screen in `src/features/setup/`
    - "Start a team" (team name and your name) and "Join a team" (paste a link or `#team=<id>`, then your name); open the saved team immediately on launch, offline included; handle `#team=<id>` on load
    - Show the "Demo only: do not enter real patient information" notice and a clear message for an invalid join link, keeping the start and join options
    - Component tests for each path
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 2.1_

  - [ ] 6.2 Build the status bar and sync badge in `src/features/status/`
    - Copy the stock book's current status bar and sync badge from `apps/stock-book/src/features/status/` and adapt only imports and names (status dot and word: offline, connecting, syncing, synced; "N waiting to sync"; `SyncBadge` "on this phone only" or "synced" reused by rows)
    - No sync status on the setup and loading screens: they show only "No team on this phone yet"
    - No storage warning in the status bar; the storage warning lives in the install line (task 7.2)
    - Component tests for each status, the pending count, and that the setup and loading screens show no sync status
    - _Requirements: 10.1, 10.2, 10.3_

  - [ ] 6.3 Build the patients screen and registration in `src/features/patients/`
    - Search box that doubles as "register new patient" (name, village, sex, birth date or estimated age, phone); while a typed name and village match an existing patient, show "A patient with this name and village already exists" and offer to open it
    - Rows show name, village, age, allergy flag, "possible duplicate" badge and sync badge; tap targets of at least 48 px
    - Component tests for search ignoring case and accents, the duplicate warning, and the duplicate badge
    - _Requirements: 3.1, 3.3, 3.4, 3.5, 3.6, 10.3, 11.3_

  - [ ] 6.4 Build the follow-ups screen in `src/features/followups/`
    - List from `followUpsDue` with patient name, village and days overdue; tapping opens the patient; empty state; `today` comes from `src/lib/today.ts`
    - Component tests with sample visits, including a patient who drops off after a newer visit
    - _Requirements: 9.2, 9.3, 9.4_

  - [ ] 6.5 Build the referrals screen in `src/features/referrals/`
    - List in the order from `order.ts` with status chips (Open, Acknowledged, Arrived, Cancelled), urgency, patient and reason, sync badge; Acknowledge button and Cancel with a required reason
    - Component tests for ordering, status chips, acknowledge and cancel
    - _Requirements: 7.2, 7.3, 7.5, 7.6, 10.3_

  - [ ] 6.6 Build the team screen in `src/features/team/`
    - Join link, QR code (copy `qr-code.tsx` from stock-book and add `qrcode` per the Overview), copy button, editable worker name, the "Demo only" notice in the header, and an "About this demo" screen (anyone with the link can join, no accounts, server data not encrypted, no analytics)
    - Component tests for link content, name change, and the warning and about text
    - _Requirements: 1.3, 1.7, 2.1, 2.2, 2.4_

  - [ ] 6.7 Build the patient screen and allergies in `src/features/patients/` and `src/features/allergies/`
    - Patient screen: editable details, active allergies at the top (or "No known allergies recorded"), open referrals, then the timeline from `timeline/order.ts`, with actions Record visit, Add allergy and Refer to facility
    - Allergy list and add form (substance, reaction, severity); entered-in-error allergies shown struck through with the reason and an "Entered in error" action requiring a reason
    - Timeline rows show place, date, reason, worker name, abnormal vitals highlighted, entered-in-error visits struck through, and a sync badge
    - An allergy or visit entered in error is shown read-only: struck through with its reason and no edit or "Entered in error" controls
    - Component tests for allergy display, adding, correcting and marking in error, read-only display of an allergy and a visit entered in error (no edit controls), and timeline contents and order
    - _Requirements: 3.7, 4.1, 4.3, 4.4, 5.5, 6.4, 8.1, 8.2, 8.3, 10.3_

  - [ ] 6.8 Build the visit form in `src/features/visits/`
    - Large home/facility toggle, date (default today from `today()` in `src/lib/today.ts`, never `toISOString()`), reason, complaint, findings, vitals with inline range errors and abnormal highlights, diagnosis, treatment and medicines given, notes, follow-up date, and a "Refer to facility" shortcut that creates a referral with reason and urgency
    - Show the patient's active allergies at the top; for a facility visit of a patient with an open referral, offer "This visit is the arrival for the referral from <date>" and call `linkArrival`
    - Component tests for vitals errors and highlights, the allergy banner, defaults, referral shortcut and arrival link
    - _Requirements: 4.4, 5.1, 5.2, 5.3, 6.3, 6.4, 7.1, 7.4, 9.1_

  - [ ] 6.9 Build the visit detail in `src/features/visits/`
    - All fields, sync badge, abnormal vitals highlighted, notes editing through `editVisit` with the base text, correction of other fields, "Mark entered in error" with a required reason, and "Create referral"
    - Show the refusal message and keep the typed text when a notes edit clashes
    - A visit entered in error is shown read-only: no field editing, no notes editing, no "Mark entered in error" and no "Create referral" controls
    - Component tests for notes editing, the clash message, entered in error, read-only display of a visit entered in error (no edit controls), and creating a referral
    - Also test that the visit form's default date is the local date at 00:30 UTC+1 (task 6.8)
    - _Requirements: 5.4, 5.5, 6.4, 7.1, 10.3_

  - [ ] 6.10 Implement demo data in `src/features/team/demo-data.ts`
    - `loadDemoData(team, worker)` using the normal actions: clearly fictional patients ("Demo: Amina Bello", "Demo Village A"), home and facility visits with vitals (one abnormal temperature), two allergies on one patient, one open urgent referral, one arrived referral and one overdue follow-up
    - Demo data dates are relative to today (from `src/lib/today.ts`, for example visits 10 days ago and follow-up 3 days ago), so the overdue follow-up is always overdue
    - Add the "Load demo patients" button to the team screen, shown only while the team has no patients
    - Tests that the loader creates the expected records, that the button is not offered once patients exist, and that the overdue follow-up is overdue for several different fixed "today" values
    - _Requirements: 2.3_

- [ ] 7. Wiring, install line and offline
  - [ ] 7.1 Wire the app shell in `src/App.tsx`
    - Bottom tabs Patients, Follow-ups, Referrals and Team with simple state (no router dependency); status bar on every screen; sheets capped at `max-w-md` and centred on wide screens; patient and visit screens opened from the lists
    - Component test that the shell opens an existing team without network and that all tabs render
    - _Requirements: 1.6, 10.1, 11.1, 11.3_

  - [ ] 7.2 Implement the install line in `src/features/install/`
    - Copy the stock book's current compact install line from `apps/stock-book/src/features/install/` exactly, adapting only imports and names: "Storage not protected" while `space.persisted` is false, otherwise "Install for quick access"; on iOS "tap Share, then Add to Home Screen"; dismissal remembered (dismiss store); details shown on tap. Do not call `navigator.storage.persist` again
    - Mount it on every screen of an open team
    - Component tests for each message, the iOS line, dismissal being remembered, and details on tap
    - _Requirements: 10.4, 11.2_

  - [ ] 7.3 Verify the production build and add the deploy script
    - Add a test that reads the build config and checks the manifest and service worker are produced
    - Add a `deploy` script: `wrangler pages deploy dist --project-name revenant-health-log`
    - Stop before any deploy: do not run wrangler or deploy. The user runs `pnpm --filter @revenant/health-log run deploy` themselves
    - _Requirements: 11.1, 11.2_

- [ ] 8. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are not marked optional (as in the stock book), because Properties 1 to 8 are the main evidence for the app's guarantees and the workspace rules require convergence tests for anything that merges.
- Convergence properties (1, 2, 3, 6, 7, 8) run through core's fake room with at least 100 runs each; if core changes, run `pnpm typecheck` and `pnpm test` there too.
- Manual checks (Lighthouse PWA audit, two phones in airplane mode on the deployed app) are not coding tasks and are not listed here.
- Out of scope per the requirements: bed management, booking, pharmacy, labs, accounts, encryption and patient merging.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.2", "2.4", "2.5", "2.6", "2.8", "2.9", "2.10"] },
    { "id": 2, "tasks": ["2.3", "2.7", "3.1", "3.3"] },
    { "id": 3, "tasks": ["3.2", "3.4", "3.5", "3.6", "3.7"] },
    { "id": 4, "tasks": ["4.1", "4.2", "4.3", "4.4", "4.5", "4.6"] },
    { "id": 5, "tasks": ["5"] },
    { "id": 6, "tasks": ["6.1", "6.2"] },
    { "id": 7, "tasks": ["6.3", "6.4", "6.5", "6.6"] },
    { "id": 8, "tasks": ["6.7"] },
    { "id": 9, "tasks": ["6.8"] },
    { "id": 10, "tasks": ["6.9", "6.10"] },
    { "id": 11, "tasks": ["7.1"] },
    { "id": 12, "tasks": ["7.2", "7.3"] },
    { "id": 13, "tasks": ["8"] }
  ]
}
```
