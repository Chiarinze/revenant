import { generateSpaceId, openSpace, type Space } from "@revenant/core";
import { schema, type StockSchema } from "../schema";
import type { ParsedJoinLink } from "./join-link";
import { clearShopId, getShopId, setShopId } from "./shop-store";
import { isValidShopId } from "./shop-id";

export type Shop = Space<StockSchema["collections"]>;

/** Sync host used when `VITE_SYNC_HOST` is not set. */
export const DEFAULT_SYNC_HOST = "revenant-sync.thearinze.workers.dev";

/** Network layer override, for tests only. */
type TransportOverride = Parameters<typeof openSpace>[0]["_transport"];

export interface OpenShopOptions {
  /** Sync server host. Defaults to `VITE_SYNC_HOST`, then `DEFAULT_SYNC_HOST`. */
  host?: string;
  /** @internal Test-only transport, such as core's fake room. */
  transport?: NonNullable<TransportOverride>;
}

export function syncHost(): string {
  const fromEnv: unknown = import.meta.env["VITE_SYNC_HOST"];
  return typeof fromEnv === "string" && fromEnv.trim() !== ""
    ? fromEnv.trim()
    : DEFAULT_SYNC_HOST;
}

/**
 * Opens a shop from local storage and starts syncing in the background.
 * Resolves without waiting for the network, so it works offline.
 */
export function openShop(spaceId: string, options: OpenShopOptions = {}): Promise<Shop> {
  return openSpace({
    id: spaceId,
    schema,
    sync: { host: options.host ?? syncHost() },
    ...(options.transport !== undefined ? { _transport: options.transport } : {}),
  });
}

export interface OpenedShop {
  spaceId: string;
  space: Shop;
}

/** Starts a new shop with a fresh random ID and remembers it on this phone. */
export async function startNewShop(options: OpenShopOptions = {}): Promise<OpenedShop> {
  const spaceId = generateSpaceId();
  const space = await openShop(spaceId, options);
  setShopId(spaceId);
  return { spaceId, space };
}

/** Joins the shop named by a successfully parsed join link and remembers it. */
export async function joinShop(
  link: Extract<ParsedJoinLink, { ok: true }>,
  options: OpenShopOptions = {},
): Promise<OpenedShop> {
  const space = await openShop(link.spaceId, options);
  setShopId(link.spaceId);
  return { spaceId: link.spaceId, space };
}

/**
 * Opens the shop saved on this phone, or returns `null` when there is none.
 * A saved ID that is no longer valid is forgotten.
 */
export async function openSavedShop(options: OpenShopOptions = {}): Promise<OpenedShop | null> {
  const spaceId = getShopId();
  if (spaceId === null) return null;
  if (!isValidShopId(spaceId)) {
    clearShopId();
    return null;
  }
  return { spaceId, space: await openShop(spaceId, options) };
}
