/**
 * Test helpers: several "phones" that sync through core's fake room.
 * Imported by relative path from tests only. Never used by the app.
 */
import { generateSpaceId, openSpace } from "@revenant/core";
import { IDBFactory } from "fake-indexeddb";
import { FakeRoom, type FakeTransport } from "../../../../packages/core/src/sync/fake-room";
import { schema } from "../schema";
import { openShop, type Shop } from "../space/open-shop";

export interface Phone {
  space: Shop;
  transport: FakeTransport;
}

/** Gives the test a clean IndexedDB, so nothing leaks between runs. */
export function resetIndexedDb(): void {
  globalThis.indexedDB = new IDBFactory();
}

/** A room that holds the server's copy of the shop. */
export async function createRoom(): Promise<{ room: FakeRoom; close: () => Promise<void> }> {
  const roomSpace = await openSpace({ id: generateSpaceId(), schema });
  return { room: new FakeRoom(roomSpace), close: () => roomSpace.close() };
}

/**
 * Opens a phone that starts offline. Each phone has its own local database,
 * as separate devices do.
 */
export async function openPhone(room: FakeRoom): Promise<Phone> {
  const transport = room.createTransport();
  const space = await openShop(generateSpaceId(), { transport });
  transport.attach(space);
  // openSpace connects at once. Start offline instead.
  transport.disconnect();
  return { space, transport };
}

/** Opens `count` phones, all offline. */
export async function openPhones(room: FakeRoom, count: number): Promise<Phone[]> {
  const phones: Phone[] = [];
  for (let i = 0; i < count; i++) phones.push(await openPhone(room));
  return phones;
}

/** Takes every phone offline, as when the network drops. */
export function goOffline(phones: readonly Phone[]): void {
  for (const phone of phones) phone.transport.disconnect();
}

/** One delivery by the fake network: which queued message, and whether a copy stays queued. */
export interface Delivery {
  index: number;
  duplicate: boolean;
}

/**
 * Reconnects every phone. The network first delivers `deliveries` in the
 * given order, with repeats, then everything left is delivered and confirmed.
 */
export function syncWithReordering(
  room: FakeRoom,
  phones: readonly Phone[],
  deliveries: readonly Delivery[],
): void {
  for (const phone of phones) phone.transport.connect();
  for (const { index, duplicate } of deliveries) room.deliver(index, duplicate);
  room.deliverAll();
  for (const phone of phones) phone.transport.requestConfirm();
  room.deliverAll();
}

/** Closes every phone's space. */
export async function closePhones(phones: readonly Phone[]): Promise<void> {
  for (const phone of phones) await phone.space.close();
}

/** Connects every phone and delivers every message until nothing is left. */
export function syncAll(room: FakeRoom, phones: readonly Phone[]): void {
  for (const phone of phones) phone.transport.connect();
  room.deliverAll();
  // A second round lets updates that arrived late reach the other phones.
  for (const phone of phones) phone.transport.requestConfirm();
  room.deliverAll();
}
