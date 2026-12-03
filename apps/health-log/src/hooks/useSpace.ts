import { useSyncExternalStore } from "react";
import type { RecordSyncStatus, Snapshot, SyncStatus } from "@revenant/core";
import type { HealthSchema } from "../schema";
import type { Team } from "../space/open-team";

export type TeamSnapshot = Snapshot<HealthSchema["collections"]>;
export type Patient = TeamSnapshot["patients"][number];
export type Allergy = TeamSnapshot["allergies"][number];
export type Visit = TeamSnapshot["visits"][number];
export type Referral = TeamSnapshot["referrals"][number];

/**
 * Reads the whole team and re-renders when it changes, whether the change
 * came from this phone or arrived from sync. React stays in the app. Core has
 * no React code.
 */
export function useSpace(space: Team): TeamSnapshot {
  return useSyncExternalStore(space.subscribe, space.getSnapshot);
}

export function usePatients(space: Team): Patient[] {
  return useSpace(space).patients;
}

export function useAllergies(space: Team): Allergy[] {
  return useSpace(space).allergies;
}

export function useVisits(space: Team): Visit[] {
  return useSpace(space).visits;
}

export function useReferrals(space: Team): Referral[] {
  return useSpace(space).referrals;
}

/** `offline`, `connecting`, `syncing` or `synced`. */
export function useSyncStatus(space: Team): SyncStatus {
  return useSyncExternalStore(space.subscribe, () => space.status);
}

/** `local` while a record's changes are saved only on this phone, else `synced`. */
export function useRecordStatus(
  space: Team,
  collection: keyof HealthSchema["collections"],
  id: string,
): RecordSyncStatus {
  return useSyncExternalStore(space.subscribe, () => space.recordStatus(collection, id));
}

/** Number of records with changes the server has not confirmed. */
export function usePendingCount(space: Team): number {
  return useSyncExternalStore(space.subscribe, () => space.pendingCount);
}

/** Whether the browser granted durable storage. */
export function usePersisted(space: Team): boolean {
  return useSyncExternalStore(space.subscribe, () => space.persisted);
}
