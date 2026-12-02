// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { generateSpaceId } from "@revenant/core";
import {
  DEFAULT_SYNC_HOST,
  joinShop,
  openSavedShop,
  startNewShop,
  syncHost,
  type Shop,
} from "./open-shop";
import { parseJoinLink } from "./join-link";
import { getShopId, setShopId } from "./shop-store";
import { createRoom, openPhone, resetIndexedDb } from "../test-support/phones";
import type { FakeRoom } from "../../../../packages/core/src/sync/fake-room";

let room: FakeRoom;
let closeRoom: () => Promise<void>;
const opened: Shop[] = [];

beforeEach(async () => {
  localStorage.clear();
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
});

afterEach(async () => {
  for (const space of opened.splice(0)) await space.close();
  await closeRoom();
});

describe("syncHost", () => {
  it("falls back to the default host when VITE_SYNC_HOST is not set", () => {
    expect(syncHost()).toBe(DEFAULT_SYNC_HOST);
  });
});

describe("startNewShop", () => {
  it("opens a new shop with a valid random ID and remembers it", async () => {
    const { spaceId, space } = await startNewShop({ transport: room.createTransport() });
    opened.push(space);
    expect(spaceId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(getShopId()).toBe(spaceId);
    expect(space.getSnapshot()).toEqual({ products: [], sales: [] });
  });

  it("makes a different shop every time", async () => {
    const a = await startNewShop({ transport: room.createTransport() });
    const b = await startNewShop({ transport: room.createTransport() });
    opened.push(a.space, b.space);
    expect(a.spaceId).not.toBe(b.spaceId);
  });

  it("starts offline: the shop works before any network message arrives", async () => {
    const { space } = await startNewShop({ transport: room.createTransport() });
    opened.push(space);
    const id = space.collection("products").create({ name: "Rice", unit: "bag", priceKobo: 100, lowStockAt: 3 });
    expect(space.collection("products").get(id)?.name).toBe("Rice");
  });
});

describe("joinShop", () => {
  it("opens the shop named by the link and remembers it", async () => {
    const id = generateSpaceId();
    const parsed = parseJoinLink(`https://stock.example.com/#shop=${id}`);
    if (!parsed.ok) throw new Error(parsed.reason);
    const { spaceId, space } = await joinShop(parsed, { transport: room.createTransport() });
    opened.push(space);
    expect(spaceId).toBe(id);
    expect(getShopId()).toBe(id);
  });
});

describe("openSavedShop", () => {
  it("returns null when no shop is saved", async () => {
    expect(await openSavedShop()).toBeNull();
  });

  it("reopens the saved shop with its local data", async () => {
    const first = await startNewShop({ transport: room.createTransport() });
    first.space.collection("products").create({ name: "Garri", unit: "bag", priceKobo: 500, lowStockAt: 3 });
    await first.space.close();

    const again = await openSavedShop({ transport: room.createTransport() });
    expect(again).not.toBeNull();
    if (again === null) return;
    opened.push(again.space);
    expect(again.spaceId).toBe(first.spaceId);
    expect(again.space.getSnapshot().products.map((p) => p.name)).toEqual(["Garri"]);
  });

  it("forgets a saved ID that is not valid", async () => {
    setShopId("bad id");
    expect(await openSavedShop()).toBeNull();
    expect(getShopId()).toBeNull();
  });
});

describe("two phones in one shop", () => {
  it("share products through the room", async () => {
    const a = await openPhone(room);
    const b = await openPhone(room);
    opened.push(a.space, b.space);
    a.space.collection("products").create({ name: "Rice", unit: "bag", priceKobo: 100, lowStockAt: 3 });
    a.transport.connect();
    b.transport.connect();
    room.deliverAll();
    expect(b.space.getSnapshot().products.map((p) => p.name)).toEqual(["Rice"]);
  });
});
