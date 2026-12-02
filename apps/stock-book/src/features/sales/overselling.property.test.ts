// @vitest-environment jsdom
/**
 * Property 5: Overselling is recorded, never lost.
 *
 * Validates: Requirements 3.3
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { addProduct, restock, sellProduct } from "./actions";
import { needsStockCheck } from "./totals";
import {
  closePhones,
  createRoom,
  goOffline,
  openPhones,
  resetIndexedDb,
  syncAll,
  syncWithReordering,
} from "../../test-support/phones";

const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 5: overselling is recorded, never lost", () => {
  it("keeps every sale and marks the product 'check stock' on every phone", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.integer({ min: 0, max: 10 }),
        fc.array(fc.array(fc.integer({ min: 1, max: 10 }), { maxLength: 6 }), {
          minLength: 3,
          maxLength: 3,
        }),
        fc.array(deliveryArb, { maxLength: 40 }),
        async (count, startingStock, salesByPhone, deliveries) => {
          // Sales for the phones that exist. Make sure the phones together sell more than is in stock.
          const plan = salesByPhone.slice(0, count).map((s) => [...s]);
          const sold = plan.flat().reduce((a, b) => a + b, 0);
          if (sold <= startingStock) plan[0]!.push(startingStock - sold + 1);
          const totalSold = plan.flat().reduce((a, b) => a + b, 0);

          resetIndexedDb();
          const { room, close } = await createRoom();
          const phones = await openPhones(room, count);
          try {
            const added = addProduct(phones[0]!.space, { name: "Rice", unit: "bag", priceKobo: 150000 });
            if (!added.ok) throw new Error(added.error);
            if (startingStock > 0) restock(phones[0]!.space, added.value.id, startingStock);
            syncAll(room, phones);
            goOffline(phones);

            plan.forEach((quantities, i) => {
              for (const qty of quantities) {
                expect(sellProduct(phones[i]!.space, added.value.id, qty).ok).toBe(true);
              }
            });

            syncWithReordering(room, phones, deliveries);

            const first = phones[0]!.space.getSnapshot();
            for (const phone of phones) {
              const snap = phone.space.getSnapshot();
              // Every sale is kept, with its quantity.
              expect(snap.sales).toHaveLength(plan.flat().length);
              expect(snap.sales.reduce((sum, s) => sum + s.quantity, 0)).toBe(totalSold);
              // Stock is below zero and the product is marked.
              const product = snap.products[0]!;
              expect(product.stock).toBe(startingStock - totalSold);
              expect(product.stock).toBeLessThan(0);
              expect(needsStockCheck(product)).toBe(true);
              expect(snap).toEqual(first);
            }
          } finally {
            await closePhones(phones);
            await close();
          }
        },
      ),
      { numRuns: 25 },
    );
  }, 120_000);

  it("keeps both sales when two offline phones each sell the last bag", async () => {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phones = await openPhones(room, 2);
    try {
      const added = addProduct(phones[0]!.space, { name: "Rice", unit: "bag", priceKobo: 150000 });
      if (!added.ok) throw new Error(added.error);
      restock(phones[0]!.space, added.value.id, 1);
      syncAll(room, phones);
      goOffline(phones);

      expect(sellProduct(phones[0]!.space, added.value.id, 1).ok).toBe(true);
      expect(sellProduct(phones[1]!.space, added.value.id, 1).ok).toBe(true);
      // Neither phone saw anything wrong while offline.
      expect(needsStockCheck(phones[0]!.space.getSnapshot().products[0]!)).toBe(false);

      syncWithReordering(room, phones, []);
      for (const phone of phones) {
        const snap = phone.space.getSnapshot();
        expect(snap.sales).toHaveLength(2);
        expect(snap.products[0]!.stock).toBe(-1);
        expect(needsStockCheck(snap.products[0]!)).toBe(true);
      }
    } finally {
      await closePhones(phones);
      await close();
    }
  });
});
