import { collection, counter, defineSchema, text, value } from "@revenant/core";

/**
 * The stock book's data. This is the only place merge rules are declared.
 *
 * - `products` are keyed by name, so two phones adding "Rice" get one product.
 *   `stock` is a counter: restocks and sales from every phone add up exactly.
 * - `sales` store what happened. Totals are calculated, never stored.
 */
export const schema = defineSchema({
  products: collection(
    {
      name: value<string>(),
      unit: value<string>(),
      priceKobo: value<number>(),
      lowStockAt: value<number>(),
      stock: counter(),
      notes: text(),
    },
    { key: (p) => p.name },
  ),
  sales: collection({
    productId: value<string>(),
    quantity: value<number>(),
    priceKobo: value<number>(),
    /** Snapshot at sale time, so sales of a deleted product still display. */
    productName: value<string>(),
    /** For display grouping only. Never used to decide what wins. */
    soldAt: value<number>(),
  }),
});

export type StockSchema = typeof schema;
