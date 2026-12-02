import { useSyncExternalStore } from "react";
import type { RecordSyncStatus, Snapshot, SyncStatus } from "@revenant/core";
import type { StockSchema } from "../schema";
import type { Shop } from "../space/open-shop";

export type ShopSnapshot = Snapshot<StockSchema["collections"]>;
export type Product = ShopSnapshot["products"][number];
export type Sale = ShopSnapshot["sales"][number];

/**
 * Reads the whole shop and re-renders when it changes, whether the change
 * came from this phone or arrived from sync. React stays in the app. Core has
 * no React code.
 */
export function useSpace(space: Shop): ShopSnapshot {
  return useSyncExternalStore(space.subscribe, space.getSnapshot);
}

export function useProducts(space: Shop): Product[] {
  return useSpace(space).products;
}

export function useSales(space: Shop): Sale[] {
  return useSpace(space).sales;
}

/** `offline`, `connecting`, `syncing` or `synced`. */
export function useSyncStatus(space: Shop): SyncStatus {
  return useSyncExternalStore(space.subscribe, () => space.status);
}

/** `local` while a record's changes are saved only on this phone, else `synced`. */
export function useRecordStatus(
  space: Shop,
  collection: keyof StockSchema["collections"],
  id: string,
): RecordSyncStatus {
  return useSyncExternalStore(space.subscribe, () => space.recordStatus(collection, id));
}

/** Number of records with changes the server has not confirmed. */
export function usePendingCount(space: Shop): number {
  return useSyncExternalStore(space.subscribe, () => space.pendingCount);
}

/** Whether the browser granted durable storage. */
export function usePersisted(space: Shop): boolean {
  return useSyncExternalStore(space.subscribe, () => space.persisted);
}
