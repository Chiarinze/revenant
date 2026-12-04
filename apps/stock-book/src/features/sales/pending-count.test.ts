// @vitest-environment jsdom
/**
 * What "N waiting to sync" means: the number of pending changes, one per local
 * transaction. A sale (sale record and stock) is one change. Repeated edits of
 * one record count once while they wait, because a record keeps only its
 * newest pending change per device. This is intended.
 */
import { describe, it, expect } from "vitest";
import { addProduct, restock, sellProduct, undoSale } from "./actions";
import {
  closePhones,
  createRoom,
  goOffline,
  openPhones,
  resetIndexedDb,
  syncAll,
} from "../../test-support/phones";

async function setup() {
  resetIndexedDb();
  const { room, close } = await createRoom();
  const phones = await openPhones(room, 2);
  const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
  const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 125_000 });
  if (!added.ok) throw new Error(added.error);
  const id = added.value.id;
  restock(a.space, id, 10);
  syncAll(room, phones);
  expect(a.space.pendingCount).toBe(0);
  goOffline(phones);
  return { room, phones, a, b, id, close };
}

function sell(space: Parameters<typeof sellProduct>[0], id: string, qty: number): string {
  const sold = sellProduct(space, id, qty);
  if (!sold.ok) throw new Error(sold.error);
  return sold.value;
}

describe("pending count", () => {
  it("one sale offline is one pending change, with both records local", async () => {
    const { phones, a, id, close } = await setup();
    try {
      const saleId = sell(a.space, id, 3);
      expect(a.space.pendingCount).toBe(1);
      expect(a.space.recordStatus("sales", saleId)).toBe("local");
      expect(a.space.recordStatus("products", id)).toBe("local");
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("two sales of the same product are two pending changes", async () => {
    const { phones, a, id, close } = await setup();
    try {
      sell(a.space, id, 1);
      sell(a.space, id, 2);
      expect(a.space.pendingCount).toBe(2);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("each phone counts its own sale", async () => {
    const { phones, a, b, id, close } = await setup();
    try {
      sell(a.space, id, 1);
      sell(b.space, id, 1);
      expect(a.space.pendingCount).toBe(1);
      expect(b.space.pendingCount).toBe(1);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("a sale then its undo is one pending change, and stock is back", async () => {
    const { phones, a, id, close } = await setup();
    try {
      const saleId = sell(a.space, id, 3);
      expect(undoSale(a.space, saleId).ok).toBe(true);
      // The undo replaces the sale's pending change on both records.
      expect(a.space.pendingCount).toBe(1);
      expect(a.space.collection("products").get(id)?.stock).toBe(10);
      expect(a.space.collection("sales").all()).toHaveLength(0);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("restocking the same product twice counts once while pending", async () => {
    const { phones, a, id, close } = await setup();
    try {
      restock(a.space, id, 5);
      restock(a.space, id, 5);
      expect(a.space.collection("products").get(id)?.stock).toBe(20);
      expect(a.space.pendingCount).toBe(1);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("a sale reaches another phone as one update, never the sale without the stock change", async () => {
    const { room, phones, a, b, id, close } = await setup();
    try {
      for (const phone of phones) phone.transport.connect();
      room.deliverAll();
      expect(room.queued).toBe(0);

      const seen: Array<{ sales: number; stock: number | undefined }> = [];
      b.space.subscribe(() => {
        seen.push({
          sales: b.space.collection("sales").all().length,
          stock: b.space.collection("products").get(id)?.stock,
        });
      });

      const saleId = sell(a.space, id, 3);
      // One update leaves phone a, so one upload waits in the room.
      expect(room.queued).toBe(1);
      expect(a.space.recordStatus("sales", saleId)).toBe("local");
      room.deliverAll();

      expect(seen.length).toBeGreaterThan(0);
      for (const state of seen) {
        const bothOrNeither =
          (state.sales === 0 && state.stock === 10) || (state.sales === 1 && state.stock === 7);
        expect(bothOrNeither).toBe(true);
      }
      expect(b.space.collection("products").get(id)?.stock).toBe(7);

      // The room has it, and the confirmation clears the pending change.
      a.transport.requestConfirm();
      room.deliverAll();
      expect(a.space.pendingCount).toBe(0);
      expect(a.space.recordStatus("sales", saleId)).toBe("synced");
      expect(a.space.recordStatus("products", id)).toBe("synced");
    } finally {
      await closePhones(phones);
      await close();
    }
  });
});
