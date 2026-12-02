// @vitest-environment jsdom
/**
 * Property 1: Stock adds up across offline phones.
 * Property 3 (integration): today's total is the same on every phone.
 *
 * Validates: Requirements 3.1, 3.2, 2.3, 3.5
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { addProduct, restock, sellProduct } from "./actions";
import { todayTotals } from "./totals";
import {
  closePhones,
  createRoom,
  goOffline,
  openPhones,
  resetIndexedDb,
  syncAll,
  syncWithReordering,
} from "../../test-support/phones";

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
const DAY_START = new Date(2026, 5, 15).getTime();
const DAY_END = new Date(2026, 5, 16).getTime();
const HOUR = 3_600_000;

const PRODUCTS = [
  { name: "Rice", priceKobo: 150000 },
  { name: "Garri", priceKobo: 45050 },
] as const;

const opArb = fc.record({
  phone: fc.nat(2),
  product: fc.nat(PRODUCTS.length - 1),
  kind: fc.constantFrom("restock" as const, "sell" as const),
  quantity: fc.integer({ min: 1, max: 20 }),
  soldAt: fc.integer({ min: DAY_START - 30 * HOUR, max: DAY_END + 30 * HOUR }),
});

const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 1: stock adds up across offline phones", () => {
  it("every phone ends with restocks minus sales, and the same sales and total", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(opArb, { minLength: 1, maxLength: 25 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        async (count, ops, deliveries) => {
          resetIndexedDb();
          const { room, close } = await createRoom();
          const phones = await openPhones(room, count);
          try {
            // Phone 0 adds the products and every phone receives them.
            for (const p of PRODUCTS) {
              const added = addProduct(phones[0]!.space, { name: p.name, unit: "bag", priceKobo: p.priceKobo });
              expect(added.ok).toBe(true);
            }
            syncAll(room, phones);
            goOffline(phones);

            // Each phone works alone.
            const expectedStock = new Map<string, number>(PRODUCTS.map((p) => [p.name, 0]));
            let expectedSales = 0;
            let expectedTotal = 0;
            let expectedToday = 0;
            for (const op of ops) {
              const phone = phones[op.phone % count]!;
              const def = PRODUCTS[op.product]!;
              const product = phone.space
                .getSnapshot()
                .products.find((p) => p.name === def.name)!;
              if (op.kind === "restock") {
                expect(restock(phone.space, product.id, op.quantity).ok).toBe(true);
                expectedStock.set(def.name, expectedStock.get(def.name)! + op.quantity);
              } else {
                expect(sellProduct(phone.space, product.id, op.quantity, op.soldAt).ok).toBe(true);
                expectedStock.set(def.name, expectedStock.get(def.name)! - op.quantity);
                expectedSales += 1;
                if (op.soldAt >= DAY_START && op.soldAt < DAY_END) {
                  expectedTotal += op.quantity * def.priceKobo;
                  expectedToday += 1;
                }
              }
            }

            syncWithReordering(room, phones, deliveries);

            const first = phones[0]!.space.getSnapshot();
            for (const phone of phones) {
              const snap = phone.space.getSnapshot();
              expect(snap.products).toHaveLength(PRODUCTS.length);
              for (const p of snap.products) {
                expect(p.stock, `${p.name} stock`).toBe(expectedStock.get(p.name));
              }
              expect(snap.sales).toHaveLength(expectedSales);
              expect(todayTotals(snap.sales, NOW)).toEqual({
                totalKobo: expectedTotal,
                count: expectedToday,
              });
              // Identical data on every phone.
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
});
