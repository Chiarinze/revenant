// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { addProduct, deleteProduct, restock, sellProduct, undoSale } from "./actions";
import {
  closePhones,
  createRoom,
  openPhones,
  resetIndexedDb,
  syncAll,
} from "../../test-support/phones";

async function twoPhones() {
  resetIndexedDb();
  const { room, close } = await createRoom();
  const phones = await openPhones(room, 2);
  const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
  const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 125_000 });
  if (!added.ok) throw new Error(added.error);
  const id = added.value.id;
  restock(a.space, id, 10);
  syncAll(room, phones);
  return { room, phones, a, b, id, close };
}

describe("undoSale", () => {
  it("removes the sale and adds the quantity back to stock", async () => {
    const { phones, a, id, close } = await twoPhones();
    try {
      const sold = sellProduct(a.space, id, 3);
      if (!sold.ok) throw new Error(sold.error);
      expect(a.space.collection("products").get(id)?.stock).toBe(7);

      expect(undoSale(a.space, sold.value).ok).toBe(true);
      expect(a.space.collection("sales").all()).toHaveLength(0);
      expect(a.space.collection("products").get(id)?.stock).toBe(10);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("works after the sale has synced to another phone, and removes it there too", async () => {
    const { room, phones, a, b, id, close } = await twoPhones();
    try {
      const sold = sellProduct(a.space, id, 4);
      if (!sold.ok) throw new Error(sold.error);
      syncAll(room, phones);
      // Phone B has the sale and the lower stock.
      expect(b.space.collection("sales").all()).toHaveLength(1);
      expect(b.space.collection("products").get(id)?.stock).toBe(6);
      expect(b.space.recordStatus("sales", sold.value)).toBe("synced");

      expect(undoSale(a.space, sold.value).ok).toBe(true);
      syncAll(room, phones);

      for (const phone of phones) {
        expect(phone.space.collection("sales").all()).toHaveLength(0);
        expect(phone.space.collection("products").get(id)?.stock).toBe(10);
      }
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("keeps a sale and a restock another phone made while this phone undoes", async () => {
    const { room, phones, a, b, id, close } = await twoPhones();
    try {
      const sold = sellProduct(a.space, id, 2);
      if (!sold.ok) throw new Error(sold.error);
      syncAll(room, phones);
      // B sells 1 and restocks 5 before A's undo reaches it.
      sellProduct(b.space, id, 1);
      restock(b.space, id, 5);
      undoSale(a.space, sold.value);
      syncAll(room, phones);
      for (const phone of phones) {
        expect(phone.space.collection("products").get(id)?.stock).toBe(10 - 1 + 5);
        expect(phone.space.collection("sales").all()).toHaveLength(1);
      }
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("says so when the sale was already removed, and does not add stock twice", async () => {
    const { phones, a, id, close } = await twoPhones();
    try {
      const sold = sellProduct(a.space, id, 3);
      if (!sold.ok) throw new Error(sold.error);
      expect(undoSale(a.space, sold.value).ok).toBe(true);
      const again = undoSale(a.space, sold.value);
      expect(again).toEqual({ ok: false, error: "This sale was already removed." });
      expect(a.space.collection("products").get(id)?.stock).toBe(10);
    } finally {
      await closePhones(phones);
      await close();
    }
  });

  it("removes the sale even when the product was deleted meanwhile", async () => {
    const { phones, a, id, close } = await twoPhones();
    try {
      const sold = sellProduct(a.space, id, 3);
      if (!sold.ok) throw new Error(sold.error);
      deleteProduct(a.space, id);
      expect(undoSale(a.space, sold.value).ok).toBe(true);
      expect(a.space.collection("sales").all()).toHaveLength(0);
    } finally {
      await closePhones(phones);
      await close();
    }
  });
});
