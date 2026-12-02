# Design Document

## Overview

`apps/health-log` is the second app on the Revenant skeleton: a visit log for a primary health team, covering home visits by community health workers and visits at the health facility. It uses `@revenant/core` for storage, sync and per-record sync status, exactly like `apps/stock-book`, and contains no merge logic of its own.

Where the stock book shows counters and natural keys, the health log shows the other half of the skeleton:

- **Random IDs where merging would be dangerous.** Two patients called "Musa Ibrahim" in the same village may be different people, so patients never get IDs from their names. Possible duplicates are flagged, never merged.
- **Sets that never lose an item.** Each allergy is its own record, so allergies added on two offline phones are all kept.
- **One-way facts instead of editable status fields.** "Entered in error" and referral progress are recorded as facts that are only ever added. Status is derived from the facts, so it cannot move backwards whatever order phones sync in.
- **Derived lists.** Follow-ups due and referral status are computed from records, never stored.

The app follows the stock book's structure and patterns (`schema.ts`, `space/`, `hooks/useSpace.ts`, `features/*`, status bar, sync badges, share screen with QR, install line, PWA config, Cloudflare Pages deploy). Small UI pieces from the stock book (status bar, sync badge, QR code, install line, join-link helpers, `changedMiddle` text edit) are copied into `apps/health-log` and adapted. Extracting them into a shared package is future work; apps must not import from each other.

## Architecture

```
apps/health-log/
  src/
    schema.ts                  collections and field kinds
    space/                     team storage, open/start/join, join links (#team=<id>)
    hooks/useSpace.ts          useSyncExternalStore hooks (same pattern as stock-book)
    features/
      patients/                register, edit, search, duplicates
      allergies/               add, mark entered in error
      visits/                  record, correct, notes, entered in error, vitals
      referrals/               create, acknowledge, cancel, derived status
      followups/               derived due list
      timeline/                patient screen ordering
      team/                    share (link + QR), worker name, about, demo data
      status/                  status bar, sync badge, install line
    App.tsx                    shell with bottom tabs
  pwa-config.ts, vite.config.ts, package.json (deploy: wrangler pages deploy dist --project-name revenant-health-log)
```

Data flow is the same as the stock book: UI → feature action (validates input) → `CollectionHandle` operation in core → Yjs document → IndexedDB and sync. UI reads through `useSpace` snapshots. Pure functions (validation, vitals parsing, derived status, follow-ups, ordering, duplicate detection) live in plain `.ts` files with unit and property tests and no React.

`VITE_SYNC_HOST` works as in the stock book, defaulting to `revenant-sync.thearinze.workers.dev`.

## Components and Interfaces

### Schema (`src/schema.ts`)

Use the same `defineSchema` / `collection` / `value` / `counter` / `text` API as `apps/stock-book/src/schema.ts`. Optional values are stored as `null`, never as missing fields. Dates are `"YYYY-MM-DD"` strings, used only for display and sorting, never to decide which edit wins.

**`team`** (natural key: the constant `"team"`, so there is one team record)
- `name: value<string>`

**`patients`** (no natural key: random IDs)
- `fullName: value<string>`
- `sex: value<"female" | "male" | "unrecorded">`
- `birthDate: value<string | null>` (`YYYY-MM-DD`)
- `birthYear: value<number | null>` (set when only an estimated age is given)
- `ageEstimated: value<boolean>`
- `village: value<string>`
- `phone: value<string | null>`
- `registeredBy: value<string>`
- `registeredOn: value<string>`

**`allergies`** (no natural key)
- `patientId: value<string>`
- `substance: value<string>`
- `reaction: value<string | null>`
- `severity: value<"mild" | "moderate" | "severe" | "unknown">`
- `recordedBy: value<string>`
- `recordedOn: value<string>`
- `errorBy: value<string | null>`, `errorReason: value<string | null>` (entered-in-error fact)

**`visits`** (no natural key)
- `patientId: value<string>`
- `place: value<"home" | "facility">`
- `visitDate: value<string>`
- `reason: value<"antenatal" | "child-health" | "fever-malaria" | "chronic" | "injury" | "other">`
- `complaint`, `findings`, `diagnosis`, `treatment: value<string>` (empty string when not filled)
- `temperatureTenthsC`, `systolic`, `diastolic`, `pulse`, `weightTenthsKg: value<number | null>`
- `followUpOn: value<string | null>`
- `referralId: value<string | null>` (set when this facility visit is the arrival for a referral)
- `recordedBy: value<string>`
- `errorBy: value<string | null>`, `errorReason: value<string | null>`
- `notes: text`

**`referrals`** (no natural key)
- `patientId: value<string>`
- `fromVisitId: value<string | null>`
- `reason: value<string>`
- `urgency: value<"routine" | "urgent">`
- `referredBy: value<string>`
- `referredOn: value<string>`
- `acknowledgedBy: value<string | null>` (fact)
- `cancelledBy: value<string | null>`, `cancelReason: value<string | null>` (fact)

Records in `allergies`, `visits` and `referrals` are never removed with `remove`. Patients are never removed either.

### One-way facts

A fact field starts as `null` at creation and is only ever written once by the app, from `null` to a non-null value. No action ever writes `null` to a fact field after creation, and corrections (`editVisit`, `editAllergy`) never include fact fields in their patch. If two phones set the same fact offline, one value wins deterministically (core's rule), and the fact is set on every phone either way.

### Actions (all return `Result<T>` like the stock book; validation first, then core)

- `patients/actions.ts`: `registerPatient(team, input)`, `editPatient(team, id, patch)`.
- `allergies/actions.ts`: `addAllergy(team, patientId, input)`, `markAllergyInError(team, id, reason)`.
- `visits/actions.ts`: `recordVisit(team, input)`, `editVisit(team, id, patch, notesBase?)` (notes use the same base-text approach as the stock book's `editProduct`), `markVisitInError(team, id, reason)`.
- `referrals/actions.ts`: `createReferral(team, input)`, `acknowledgeReferral(team, id)`, `cancelReferral(team, id, reason)`, `linkArrival(team, visitId, referralId)` (sets `visit.referralId`; only for a facility visit of the same patient).
- The worker name comes from this phone's local storage and is passed into every action that records `…By`.

### Pure functions

- `patients/match.ts`: `patientMatchKey(fullName, village)` = `normalizeKey(fullName) + "|" + normalizeKey(village)` using core's `normalizeKey`; `findPossibleDuplicates(patients)` returns the set of patient IDs whose match key is shared by two or more patients; `searchPatients(patients, query)` matches the normalised query as a substring of the normalised name or village.
- `visits/vitals.ts`: `parseTenths("37.5") → 375` by string parsing (never floating-point multiplication), `formatTenths(375) → "37.5"`; `validateVitals(v)` enforces the possible ranges from Requirement 6.3 and diastolic < systolic; `abnormalVitals(v)` returns which readings meet the thresholds in Requirement 6.4.
- `referrals/status.ts`: `referralStatus(referral, visits)`:
  1. `arrived` if any visit not entered in error has `referralId === referral.id`;
  2. else `cancelled` if `cancelledBy !== null`;
  3. else `acknowledged` if `acknowledgedBy !== null`;
  4. else `open`.
  Rank: open 0 < acknowledged 1 < cancelled 2 < arrived 3.
- `followups/due.ts`: `followUpsDue(patients, visits, today)`: for each patient take the latest visit not entered in error (latest `visitDate`, ties broken by visit ID with plain `<`); the patient is due if that visit's `followUpOn` is not null and `followUpOn <= today`. Returns `{ patientId, followUpOn, daysOverdue }` sorted by most overdue, then patient ID.
- `timeline/order.ts`: visits sorted by `visitDate` descending, then visit ID ascending (plain `<`, never `localeCompare`).
- `referrals/order.ts`: open and acknowledged first, urgent before routine, then `referredOn` ascending, then ID.

### Screens

Bottom tabs: **Patients**, **Follow-ups**, **Referrals**, **Team**. The status bar and install line appear on every screen of an open team, as in the stock book. Mobile first at 360px, tap targets at least 48px, sheets capped at `max-w-md` and centred on wide screens.

- **Setup:** start a team (team name + your name) or join (paste link or `#team=<id>`, then your name). Demo-only notice.
- **Patients:** search box that doubles as "register new patient"; while typing a name and village that match an existing patient, warn and offer to open it. Rows show name, village, age, allergy flag, "possible duplicate" badge and sync badge.
- **Patient:** details (editable), allergies at the top (or "No known allergies recorded"), open referrals, then the timeline. Actions: Record visit, Add allergy, Refer to facility.
- **Visit form:** place (home/facility, large toggle), date (default today), reason, complaint, findings, vitals with inline range errors and abnormal highlights, diagnosis, treatment and medicines given, notes, follow-up date, and "Refer to facility" shortcut. For a facility visit of a patient with an open referral, offer "This visit is the arrival for the referral from <date>". The patient's allergies are shown at the top of the form.
- **Visit detail:** all fields, sync badge, notes editing, Mark entered in error (requires a reason), Create referral.
- **Follow-ups:** due and overdue patients with days overdue.
- **Referrals:** list with status chips (Open, Acknowledged, Arrived, Cancelled) and urgency; Acknowledge and Cancel actions.
- **Team:** join link + QR, your worker name (editable), About this demo, Load demo patients (only shown while the team has no patients).

### Demo data

`team/demo-data.ts` creates clearly fictional patients (e.g. "Demo: Amina Bello", village "Demo Village A"), visits at home and facility with vitals (including one abnormal temperature), two allergies on one patient, one open urgent referral, one arrived referral and one overdue follow-up. It uses the normal actions, so the records sync like any others.

## Data Models

See the schema above. Derived values (referral status, follow-ups due, possible duplicates, abnormal vitals, timeline order) are never stored.

## Correctness Properties

### Property 1: Allergies are never lost
For any two or three phones that each add any number of allergies to the same patient while offline, after all updates are delivered in any order, with duplicates, every phone shows exactly the union of all allergies added.
**Validates: Requirements 4.2**

### Property 2: Referral status never moves backwards and does not depend on sync order
For any referral and any sequence of acknowledge, cancel and arrival-link actions spread across phones and delivered in any order, every phone shows the same status after sync, and the status after sync has a rank at least as high as the status any phone showed for that referral before sync, provided no linked visit was marked entered in error.
**Validates: Requirements 7.5, 7.6**

### Property 3: Entered in error is one-way
For any record marked entered in error on any phone, and any concurrent corrections to the same record on other phones, after sync the record is marked entered in error on every phone, and its correction fields hold one deterministic value on every phone.
**Validates: Requirements 4.3, 5.5**

### Property 4: Vitals are exact
For every integer `n` in the allowed range, `parseTenths(formatTenths(n)) === n`; for every decimal string with at most one decimal place, parsing never goes through floating-point arithmetic, and `validateVitals` accepts a reading exactly when it is inside the ranges in Requirement 6.3 and diastolic is lower than systolic.
**Validates: Requirements 6.2, 6.3**

### Property 5: Follow-ups due match the rule
For any set of patients and visits (including visits entered in error and visits on the same date), `followUpsDue` equals a straightforward reference implementation of Requirement 9.2, and recording a newer visit without a follow-up date removes that patient from the list.
**Validates: Requirements 9.2, 9.4**

### Property 6: Patients with the same name are never merged
For any two phones that register patients with the same normalised name and village while offline, after sync there is one patient record per registration, and every one of them is flagged as a possible duplicate on every phone.
**Validates: Requirements 3.2, 3.5**

### Property 7: Every phone shows the same timeline
For any set of visits created on several phones and delivered in any order, after sync each patient's timeline lists the same visits in the same order on every phone.
**Validates: Requirements 8.3**

### Property 8: Concurrent note edits both survive
For any two phones editing different parts of the same visit's notes offline, after sync both edits are present on both phones.
**Validates: Requirements 5.4**

## Error Handling

- Validation failures return `{ ok: false, error }` with a message for the screen; nothing is written. A refused edit writes no fields at all.
- Actions on a missing record return "This record no longer exists."
- Marking entered in error requires a non-empty reason; marking a record that is already in error returns a message and writes nothing.
- `linkArrival` refuses a home visit, a visit for a different patient, or a referral that is already arrived.
- A notes edit that clashes with another phone's change to the same words is refused with a message, keeping the typed text, as in the stock book.
- Invalid join links show the reason and keep the start/join options.

## Testing Strategy

- Unit tests for every pure function and action, including all validation messages and boundary values (e.g. 30.0 and 45.0 °C accepted, 29.9 and 45.1 refused; 38.0 highlighted, 37.9 not).
- Property-based tests with fast-check for Properties 1–8, at least 100 runs each. Multi-phone properties use core's fake room through a `test-support/phones.ts` helper like the stock book's, with random delivery order and duplicates.
- Component tests (Testing Library + jsdom) for the setup screen, patient registration with the duplicate warning, the visit form's vitals errors and highlights, allergy display, referral actions and the follow-ups list.
- A test that the demo data loader creates the expected records and is not offered once patients exist.
- A task is done only when `pnpm typecheck` and `pnpm test` pass in `apps/health-log`.