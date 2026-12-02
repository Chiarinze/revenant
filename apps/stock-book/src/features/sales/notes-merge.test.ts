// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { addProduct, deleteProduct, editProduct, restock } from "./actions";
import {
  closePhones,
  createRoom,
  goOffline,
  openPhones,
  resetIndexedDb,
  syncAll,
  syncWithReordering,
} from "../../test-support/phones";

describe("a product deleted and added again on one phone", () => {
  it("keeps a restock made on another phone: both phones show stock 5", async () => {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phones = await openPhones(room, 2);
    const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
    try {
      const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 150000 });
      if (!added.ok) throw new Error(added.error);
      const id = added.value.id;
      expect(restock(a.space, id, 10).ok).toBe(true);
      syncAll(room, phones);
      goOffline(phones);

      // Phone A starts Rice again from zero. Phone B restocks 5 meanwhile.
      expect(deleteProduct(a.space, id).ok).toBe(true);
      const again = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 160000 });
      expect(again.ok && again.value).toEqual({ id, existed: false });
      expect(restock(b.space, id, 5).ok).toBe(true);

      syncWithReordering(room, phones, []);

      for (const phone of phones) {
        const products = phone.space.getSnapshot().products;
        expect(products).toHaveLength(1);
        expect(products[0]).toMatchObject({ id, stock: 5, priceKobo: 160000 });
      }
    } finally {
      await closePhones(phones);
      await close();
    }
  });
});

describe("notes edited on two phones", () => {
  it("keeps both edits when phones change different parts of the same note offline", async () => {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phones = await openPhones(room, 2);
    const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
    try {
      const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 150000 });
      if (!added.ok) throw new Error(added.error);
      const id = added.value.id;
      expect(editProduct(a.space, id, { notes: "Supplier: Mama Ngozi, pays cash" }).ok).toBe(true);
      syncAll(room, phones);
      goOffline(phones);

      // Phone A changes the start. Phone B changes the end. Neither sees the other.
      expect(editProduct(a.space, id, { notes: "Vendor: Mama Ngozi, pays cash" }).ok).toBe(true);
      expect(editProduct(b.space, id, { notes: "Supplier: Mama Ngozi, pays transfer" }).ok).toBe(true);

      syncWithReordering(room, phones, []);

      for (const phone of phones) {
        const notes = phone.space.collection("products").get(id)?.notes;
        expect(notes).toBe("Vendor: Mama Ngozi, pays transfer");
      }
    } finally {
      await closePhones(phones);
      await close();
    }
  });
});
