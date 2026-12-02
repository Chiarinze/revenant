# Requirements Document

## Introduction

The Health Log is the second demo app built on the Revenant skeleton. It records patient visits made by a small primary health team: community health workers who visit homes, and staff at the health facility (clinic or hospital) they refer patients to. Phones in the community are often offline for hours. Every visit, note, allergy and referral recorded offline must survive and merge when phones reconnect, without anyone losing work.

The app is a record of what happened (who was seen, where, what was found and what was given). It deliberately does not make decisions that need a single central authority, such as assigning beds, booking appointment slots or dispensing the last unit of a medicine. Those are listed as future work.

This is a demo. Anyone with the space link can join, there are no accounts, and data on the sync server is not encrypted. The app must say this plainly and must not be used for real patient data.

The app imports only `@revenant/core` for storage and sync and contains no merge logic of its own.

## Glossary

- **Space**: one health team's shared data (one facility and its community workers), identified by a long random space ID. Called a "team" in the interface.
- **Worker**: the person using a phone. Identified only by the name they type on that phone; this is a label, not an account.
- **Patient**: a person who receives care. Patients have random IDs, never IDs built from their name.
- **Visit**: one contact with a patient, at a home or at the facility.
- **Vitals**: temperature, blood pressure, pulse and weight recorded during a visit.
- **Allergy**: a substance a patient reacts to, with the reaction.
- **Referral**: a request, usually from a home visit, for the patient to be seen at the facility.
- **Follow-up**: a date by which a patient should be seen again, set on a visit.
- **Entered in error**: a one-way mark on a record that was recorded by mistake. The record stays visible, struck through, with the reason. Clinical records are never deleted.
- **Local**: a record whose latest changes are saved only on this phone.
- **Synced**: a record whose latest changes the server has durably saved.

## Requirements

### Requirement 1: Set up and join a team

**User Story:** As a facility nurse, I want to start a team and invite community workers with a link or QR code, so that everyone records into the same shared log.

#### Acceptance Criteria

1. WHEN a user opens the app for the first time, THE SYSTEM SHALL offer two choices: start a new team or join an existing team.
2. WHEN a user starts a new team, THE SYSTEM SHALL generate a new space ID using core's `generateSpaceId`, ask for the team name and the user's name, and open the team.
3. WHEN a team is open, THE SYSTEM SHALL show a join link and a QR code that encode the space ID.
4. WHEN a user opens a join link, THE SYSTEM SHALL validate the space ID with core's `isValidSpaceId`, ask for the user's name, and open that team.
5. IF a join link contains an invalid space ID, THEN THE SYSTEM SHALL show an error and not open any team.
6. WHEN the app is reopened, THE SYSTEM SHALL open the last team used on this phone without asking again.
7. THE SYSTEM SHALL let the user change their worker name at any time; the name is saved on this phone only.

### Requirement 2: Demo honesty and privacy

**User Story:** As a judge or tester, I want the app to be honest about what it is, so that nobody mistakes the demo for a real medical records system.

#### Acceptance Criteria

1. THE SYSTEM SHALL show a visible "Demo only: do not enter real patient information" notice on the setup screen and in the team screen header.
2. THE SYSTEM SHALL explain, in an "About this demo" screen, that anyone with the link can join, that there are no accounts, and that data on the sync server is not encrypted.
3. THE SYSTEM SHALL offer a "Load demo patients" action that adds a small set of clearly fictional patients, visits, allergies and referrals, so the app can be explored without typing real data.
4. THE SYSTEM SHALL NOT send patient data anywhere other than the team's sync server, and SHALL NOT include analytics or third-party scripts.

### Requirement 3: Register patients

**User Story:** As a health worker, I want to register a patient once and find them again quickly, so that every visit is attached to the right person.

#### Acceptance Criteria

1. WHEN a worker registers a patient, THE SYSTEM SHALL require a full name and a village or address, and SHALL accept sex (female, male or not recorded), date of birth or an estimated age in years, and an optional phone number.
2. THE SYSTEM SHALL give every patient a random ID, so that two different people with the same name are never merged.
3. WHEN an estimated age is entered, THE SYSTEM SHALL store an estimated birth year and mark the age as estimated.
4. WHEN a worker types a name and village that match an existing patient (same normalised name using core's `normalizeKey`, and same normalised village), THE SYSTEM SHALL warn "A patient with this name and village already exists" and offer to open that patient instead.
5. WHEN two patients with the same normalised name and village exist (for example, registered on two offline phones), THE SYSTEM SHALL mark both as "possible duplicate" in the patient list and on the patient screen.
6. THE SYSTEM SHALL let a worker search patients by name or village, ignoring case, spaces and accents.
7. THE SYSTEM SHALL let a worker correct a patient's details after registration.

### Requirement 4: Allergies that are never lost

**User Story:** As a health worker, I want every recorded allergy to be kept, so that no patient is given something they react to.

#### Acceptance Criteria

1. WHEN a worker adds an allergy, THE SYSTEM SHALL require the substance and accept an optional reaction and severity (mild, moderate, severe or unknown).
2. WHEN two workers add allergies to the same patient on different offline phones, THE SYSTEM SHALL keep every allergy from both phones after sync.
3. THE SYSTEM SHALL NOT delete allergies. A worker may mark an allergy as entered in error with a reason; it then shows struck through.
4. THE SYSTEM SHALL show active allergies prominently at the top of the patient screen and on the visit form, or "No known allergies recorded" when there are none.

### Requirement 5: Record visits at home or at the facility

**User Story:** As a health worker, I want to record each visit with what I found and what I did, whether I am in a home or at the facility, so that the patient's whole history is in one place.

#### Acceptance Criteria

1. WHEN a worker records a visit, THE SYSTEM SHALL require the patient, the place (home or facility) and the visit date, and SHALL default the date to today and the worker name to this phone's worker name.
2. THE SYSTEM SHALL accept a reason for the visit (antenatal care, child health or immunisation, fever or malaria, chronic condition follow-up, injury, other), presenting complaint, findings, assessment or diagnosis, treatment and medicines given, and free-text notes.
3. THE SYSTEM SHALL store the worker name on the visit as the person who recorded it.
4. THE SYSTEM SHALL let a worker correct a saved visit's fields and add to its notes. WHEN two phones edit the visit's notes offline, THE SYSTEM SHALL keep both edits.
5. THE SYSTEM SHALL NOT delete visits. A worker may mark a visit as entered in error with a reason; it then shows struck through on the timeline and is excluded from follow-ups due.
6. THE SYSTEM SHALL never use a phone's clock to decide which of two conflicting edits wins; dates are labels for display and sorting only.

### Requirement 6: Vitals with safe ranges

**User Story:** As a health worker, I want vitals checked as I type them, so that typing mistakes are caught and abnormal readings stand out.

#### Acceptance Criteria

1. THE SYSTEM SHALL accept optional vitals on a visit: temperature in °C to one decimal place, systolic and diastolic blood pressure in mmHg, pulse in beats per minute, and weight in kg to one decimal place.
2. THE SYSTEM SHALL store vitals as whole numbers (temperature in tenths of a degree, weight in tenths of a kilogram) so that every phone shows exactly the same values.
3. IF a vital is outside its possible range (temperature 30.0–45.0 °C, systolic 50–260, diastolic 30–160, pulse 20–250, weight 0.5–300.0 kg), or diastolic is not lower than systolic, THEN THE SYSTEM SHALL refuse to save and say which value to check.
4. WHEN a vital is possible but abnormal for an adult (temperature 38.0 °C or higher, systolic 140 or higher, diastolic 90 or higher, pulse above 100), THE SYSTEM SHALL highlight it on the visit and the timeline.

### Requirement 7: Referrals from home to facility

**User Story:** As a community health worker, I want to refer a patient to the facility from a home visit, so that the facility knows they are coming even if I recorded the referral offline.

#### Acceptance Criteria

1. WHEN a worker records or views a visit, THE SYSTEM SHALL let them create a referral for that patient with a reason and an urgency (routine or urgent).
2. THE SYSTEM SHALL show a Referrals list with open referrals first, urgent before routine, then oldest first.
3. WHEN a facility worker acknowledges a referral, THE SYSTEM SHALL record who acknowledged it.
4. WHEN a facility visit is recorded for a referred patient, THE SYSTEM SHALL let the worker link the visit to the referral, and the referral then shows as "arrived".
5. THE SYSTEM SHALL derive a referral's status from what has been recorded (open, acknowledged, arrived, or cancelled), and a status SHALL never move backwards after two phones sync, whatever order the changes arrive in.
6. THE SYSTEM SHALL let the referring worker cancel an open referral with a reason; a cancelled referral that later has an arrived visit shows as arrived.

### Requirement 8: Patient timeline

**User Story:** As a health worker, I want to see a patient's full history at a glance, so that I know what happened before I arrived.

#### Acceptance Criteria

1. THE SYSTEM SHALL show, on the patient screen, the patient's details, active allergies, open referrals and every visit, newest first.
2. THE SYSTEM SHALL label each visit with its place (home or facility), date, reason, worker name and any abnormal vitals.
3. THE SYSTEM SHALL order visits on the same date in the same way on every phone.

### Requirement 9: Follow-ups due

**User Story:** As a health worker, I want a list of patients who are due or overdue for follow-up, so that nobody is forgotten.

#### Acceptance Criteria

1. WHEN a worker records a visit, THE SYSTEM SHALL let them set a follow-up date.
2. THE SYSTEM SHALL derive the follow-up list from visits, never store it: a patient is due when their latest visit (latest visit date, ties broken by visit ID), excluding visits entered in error, has a follow-up date of today or earlier.
3. THE SYSTEM SHALL show due and overdue patients, most overdue first, with the number of days overdue.
4. WHEN a new visit for that patient is recorded, THE SYSTEM SHALL remove them from the list without any extra action, unless the new visit sets a follow-up date of today or earlier.

### Requirement 10: Sync status

**User Story:** As a health worker, I want to see whether my records have reached the server, so that I know when it is safe to rely on the facility having them.

#### Acceptance Criteria

1. THE SYSTEM SHALL show the team's sync status (offline, connecting, syncing or synced) on every screen.
2. THE SYSTEM SHALL show the number of records with changes saved only on this phone.
3. THE SYSTEM SHALL mark each patient, visit, allergy and referral as "on this phone only" while its latest changes are local, and as synced once the server has saved them.
4. IF the browser has not granted durable storage, THEN THE SYSTEM SHALL warn that the phone may clear offline records under storage pressure.

### Requirement 11: Works offline and installs like an app

**User Story:** As a community health worker with an unreliable connection, I want the app to open and work with no network, so that I can record visits anywhere.

#### Acceptance Criteria

1. AFTER the first visit, THE SYSTEM SHALL load and work fully with no network connection.
2. THE SYSTEM SHALL be installable as a PWA with its own name, icon and theme colour.
3. THE SYSTEM SHALL be usable on a 360 px wide phone screen, with tap targets of at least 44 px and text readable without zooming.
4. WHEN the connection returns, THE SYSTEM SHALL sync without the user doing anything.

## Out of scope (future work)

- Bed and ward management, appointment booking, pharmacy dispensing and stock, billing: these need a single authority to say yes or no before the action, which conflicts with offline-first.
- Lab orders and results, imaging.
- Accounts, roles, permissions, audit logs and end-to-end encryption.
- Merging duplicate patients.
- Real patient data and compliance with the Nigeria Data Protection Act.