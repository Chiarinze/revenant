// @vitest-environment jsdom
/**
 * Property 2: One product per name.
 *
 * Validates: Requirements 2.2, 2.3
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { addProduct, restock } from "../sales/actions";
import {
  closePhones,
  createRoom,
  openPhones,
  resetIndexedDb,
  syncWithReordering,
} from "../../test-support/phones";

const BASES = ["rice", "garri", "beans"] as const;
const ACCENTS: Record<string, string> = { a: "à", e: "é", i: "ì", o: "ò", u: "ù" };

const charArb = fc.record({
  upper: fc.boolean(),
  accent: fc.boolean(),
  separator: fc.constantFrom("", "", "", " ", "-", ".", "  "),
});

/** A spelling of `base` that normalises to the same key: case, accents, spacing, punctuation. */
const variantArb = fc.constantFrom(...BASES).chain((base) =>
  fc
    .array(charArb, { minLength: base.length, maxLength: base.length })
    .map((opts) => {
      const name = [...base]
        .map((ch, i) => {
          const o = opts[i]!;
          let out = o.accent ? (ACCENTS[ch] ?? ch) : ch;
          if (o.upper) out = out.toUpperCase();
          return out + o.separator;
        })
        .join("");
      return { base, name: name.trim() === "" ? base : name };
    }),
);

const entryArb = fc.record({
  phone: fc.nat(2),
  variant: variantArb,
  quantity: fc.integer({ min: 1, max: 20 }),
});

const deliveryArb = fc.record({ index: fc.nat(1000), duplicate: fc.boolean() });

describe("Property 2: one product per name", () => {
  it("name variants added on different phones become one product each, with all stock", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(entryArb, { minLength: 1, maxLength: 12 }),
        fc.array(deliveryArb, { maxLength: 40 }),
        async (count, entries, deliveries) => {
          resetIndexedDb();
          const { room, close } = await createRoom();
          const phones = await openPhones(room, count);
          try {
            const expectedStock = new Map<string, number>();
            for (const entry of entries) {
              const phone = phones[entry.phone % count]!;
              const added = addProduct(phone.space, {
                name: entry.variant.name,
                unit: "bag",
                priceKobo: 100,
              });
              if (!added.ok) throw new Error(added.error);
              expect(restock(phone.space, added.value.id, entry.quantity).ok).toBe(true);
              const base = entry.variant.base;
              expectedStock.set(base, (expectedStock.get(base) ?? 0) + entry.quantity);
            }

            syncWithReordering(room, phones, deliveries);

            const first = phones[0]!.space.getSnapshot();
            for (const phone of phones) {
              const snap = phone.space.getSnapshot();
              // Exactly one product for each distinct name, on every phone.
              expect(snap.products).toHaveLength(expectedStock.size);
              expect(new Set(snap.products.map((p) => p.id)).size).toBe(expectedStock.size);
              const total = snap.products.reduce((sum, p) => sum + p.stock, 0);
              expect(total).toBe([...expectedStock.values()].reduce((a, b) => a + b, 0));
              expect(snap).toEqual(first);
            }
            // Each base word has exactly the stock added for it on all phones.
            const byBase = new Map<string, number>();
            for (const p of first.products) {
              const base = BASES.find((b) => p.id === `k:${b}`)!;
              byBase.set(base, p.stock);
            }
            expect(byBase).toEqual(expectedStock);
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
