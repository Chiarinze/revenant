import { describe, it, expect } from "vitest";
import { schema } from "./schema";

describe("stock book schema", () => {
  const { products, sales } = schema.collections;

  it("defines products and sales", () => {
    expect(Object.keys(schema.collections).sort()).toEqual(["products", "sales"]);
  });

  it("declares product fields with the right merge kinds", () => {
    expect(Object.fromEntries(Object.entries(products.fields).map(([k, v]) => [k, v.kind]))).toEqual({
      name: "value",
      unit: "value",
      priceKobo: "value",
      lowStockAt: "value",
      stock: "counter",
      notes: "text",
    });
  });

  it("keys products by name", () => {
    expect(products.key).toBeDefined();
    const key = products.key as (p: { name: string }) => string;
    expect(key({ name: "Rice" })).toBe("Rice");
  });

  it("declares sale fields as single values, with no natural key", () => {
    expect(Object.fromEntries(Object.entries(sales.fields).map(([k, v]) => [k, v.kind]))).toEqual({
      productId: "value",
      quantity: "value",
      priceKobo: "value",
      productName: "value",
      soldAt: "value",
    });
    expect(sales.key).toBeUndefined();
  });
});
