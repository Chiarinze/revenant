// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  addProduct,
  deleteProduct,
  editProduct,
  restock,
  sellProduct,
} from "./actions";
import { needsStockCheck } from "./totals";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";
import type { Shop } from "../../space/open-shop";

let phone: Phone;
let space: Shop;
let closeRoom: () => Promise<void>;

beforeEach(async () => {
  resetIndexedDb();
  const made = await createRoom();
  closeRoom = made.close;
  phone = await openPhone(made.room);
  space = phone.space;
});

afterEach(async () => {
  await space.close();
  await closeRoom();
});

function add(name = "Rice", priceKobo = 150000): string {
  const result = addProduct(space, { name, unit: "bag", priceKobo });
  if (!result.ok) throw new Error(result.error);
  return result.value.id;
}

const product = (id: string) => space.collection("products").get(id);

describe("addProduct", () => {
  it("adds a product with the default low-stock level of 3 and no stock", () => {
    const id = add();
    expect(product(id)).toMatchObject({
      name: "Rice",
      unit: "bag",
      priceKobo: 150000,
      lowStockAt: 3,
      stock: 0,
      notes: "",
    });
  });

  it("trims the name and unit", () => {
    const result = addProduct(space, { name: "  Garri ", unit: " bag ", priceKobo: 100 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(product(result.value.id)).toMatchObject({ name: "Garri", unit: "bag" });
  });

  it("keeps the existing product when the name matches, and says so", () => {
    const first = addProduct(space, { name: "Rice (50 kg)", unit: "bag", priceKobo: 100 });
    const second = addProduct(space, { name: "rice 50KG", unit: "carton", priceKobo: 999 });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.value.id).toBe(first.value.id);
    expect(first.value.existed).toBe(false);
    expect(second.value.existed).toBe(true);
    expect(product(first.value.id)).toMatchObject({ unit: "bag", priceKobo: 100 });
    expect(space.getSnapshot().products).toHaveLength(1);
  });

  it("keeps the original price and unit when an existing name is added again", () => {
    const first = addProduct(space, { name: "Rice", unit: "bag", priceKobo: 150000, lowStockAt: 7 });
    if (!first.ok) throw new Error(first.error);
    restock(space, first.value.id, 4);

    const again = addProduct(space, { name: "RICE", unit: "carton", priceKobo: 999900, lowStockAt: 1 });
    expect(again.ok).toBe(true);
    if (!again.ok) return;

    expect(again.value).toEqual({ id: first.value.id, existed: true });
    expect(space.getSnapshot().products).toHaveLength(1);
    expect(product(first.value.id)).toMatchObject({
      name: "Rice",
      unit: "bag",
      priceKobo: 150000,
      lowStockAt: 7,
      stock: 4,
    });
  });

  it("adding a deleted product's name again restores it with the new values and zero stock", () => {
    const first = addProduct(space, { name: "Rice 50kg", unit: "bag", priceKobo: 150000, lowStockAt: 7 });
    if (!first.ok) throw new Error(first.error);
    restock(space, first.value.id, 10);
    editProduct(space, first.value.id, { notes: "Supplier: Mama Ngozi" });
    deleteProduct(space, first.value.id);
    expect(space.getSnapshot().products).toHaveLength(0);

    const again = addProduct(space, {
      name: "rice 50 KG",
      unit: "carton",
      priceKobo: 99900,
      lowStockAt: 2,
    });
    if (!again.ok) throw new Error(again.error);

    expect(again.value).toEqual({ id: first.value.id, existed: false });
    const shown = space.getSnapshot().products;
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({
      name: "rice 50 KG",
      unit: "carton",
      priceKobo: 99900,
      lowStockAt: 2,
      stock: 0,
      notes: "",
    });
  });

  it("restoring a product with stock exactly 0 does not touch the stock counter", () => {
    const first = addProduct(space, { name: "Rice", unit: "bag", priceKobo: 100 });
    if (!first.ok) throw new Error(first.error);
    restock(space, first.value.id, 3);
    sellProduct(space, first.value.id, 3);
    expect(product(first.value.id)?.stock).toBe(0);
    deleteProduct(space, first.value.id);

    const products = space.collection("products");
    const decrement = vi.spyOn(products, "decrement");
    const increment = vi.spyOn(products, "increment");
    try {
      const again = addProduct(space, { name: "Rice", unit: "bag", priceKobo: 100 });
      expect(again.ok).toBe(true);
      expect(decrement).not.toHaveBeenCalled();
      expect(increment).not.toHaveBeenCalled();
      expect(product(first.value.id)?.stock).toBe(0);
    } finally {
      decrement.mockRestore();
      increment.mockRestore();
    }
  });

  it("restoring a product that was oversold also starts again from zero", () => {
    const first = addProduct(space, { name: "Rice", unit: "bag", priceKobo: 100 });
    if (!first.ok) throw new Error(first.error);
    sellProduct(space, first.value.id, 4);
    expect(product(first.value.id)?.stock).toBe(-4);
    deleteProduct(space, first.value.id);

    const again = addProduct(space, { name: "Rice", unit: "bag", priceKobo: 100 });
    expect(again.ok).toBe(true);
    expect(product(first.value.id)?.stock).toBe(0);
  });

  it("a brand new product writes nothing extra", () => {
    const result = addProduct(space, { name: "Garri", unit: "bag", priceKobo: 100 });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.existed).toBe(false);
    expect(product(result.value.id)).toMatchObject({ name: "Garri", stock: 0, lowStockAt: 3 });
  });

  it.each([
    ["empty name", { name: "  ", unit: "bag", priceKobo: 100 }],
    ["punctuation-only name", { name: "!!!", unit: "bag", priceKobo: 100 }],
    ["empty unit", { name: "Rice", unit: " ", priceKobo: 100 }],
    ["negative price", { name: "Rice", unit: "bag", priceKobo: -1 }],
    ["fractional price", { name: "Rice", unit: "bag", priceKobo: 10.5 }],
    ["negative low-stock level", { name: "Rice", unit: "bag", priceKobo: 1, lowStockAt: -1 }],
    ["fractional low-stock level", { name: "Rice", unit: "bag", priceKobo: 1, lowStockAt: 1.5 }],
  ])("rejects %s and writes nothing", (_label, input) => {
    expect(addProduct(space, input).ok).toBe(false);
    expect(space.getSnapshot().products).toHaveLength(0);
  });
});

describe("editProduct", () => {
  it("changes unit, price and low-stock level", () => {
    const id = add();
    const result = editProduct(space, id, { unit: "carton", priceKobo: 200000, lowStockAt: 10 });
    expect(result.ok).toBe(true);
    expect(product(id)).toMatchObject({ unit: "carton", priceKobo: 200000, lowStockAt: 10 });
  });

  it("sets and replaces notes", () => {
    const id = add();
    editProduct(space, id, { notes: "Supplier: Mama Ngozi" });
    expect(product(id)?.notes).toBe("Supplier: Mama Ngozi");
    editProduct(space, id, { notes: "New supplier" });
    expect(product(id)?.notes).toBe("New supplier");
    editProduct(space, id, { notes: "" });
    expect(product(id)?.notes).toBe("");
  });

  it("applies only the change from notesBase on top of the current notes", () => {
    const id = add();
    editProduct(space, id, { notes: "Supplier: Mama Ngozi, pays cash" });
    // Another phone's edit arrives after the sheet opened with the text above.
    editProduct(space, id, { notes: "Supplier: Mama Ngozi, pays transfer" });
    const result = editProduct(space, id, {
      notes: "Vendor: Mama Ngozi, pays cash",
      notesBase: "Supplier: Mama Ngozi, pays cash",
    });
    expect(result.ok).toBe(true);
    expect(product(id)?.notes).toBe("Vendor: Mama Ngozi, pays transfer");
  });

  it("changes nothing when notes conflict, not even other fields", () => {
    const id = add();
    editProduct(space, id, { notes: "Supplier: Mama Ngozi" });
    editProduct(space, id, { notes: "Supplier: Oga Bello" });
    const result = editProduct(space, id, {
      unit: "carton",
      notes: "Supplier: Mama Ada",
      notesBase: "Supplier: Mama Ngozi",
    });
    expect(result.ok).toBe(false);
    expect(product(id)).toMatchObject({ unit: "bag", notes: "Supplier: Oga Bello" });
  });

  it("fixes the spelling of a name that keeps the same key", () => {
    const id = add("rice");
    expect(editProduct(space, id, { name: "Rice" }).ok).toBe(true);
    expect(product(id)?.name).toBe("Rice");
  });

  it("explains when a name change would make a different product", () => {
    const id = add("Rice");
    const result = editProduct(space, id, { name: "Beans" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/different product/);
    expect(product(id)?.name).toBe("Rice");
  });

  it("refuses a different name before touching anything else in the same edit", () => {
    const id = add("Rice");
    expect(editProduct(space, id, { name: "Rise", unit: "carton", notes: "x" }).ok).toBe(false);
    expect(product(id)).toMatchObject({ name: "Rice", unit: "bag", notes: "" });
  });

  it("accepts spacing, case and accent changes as the same product", () => {
    const id = add("Rice 50kg");
    expect(editProduct(space, id, { name: "RICE (50 kg)" }).ok).toBe(true);
    expect(product(id)?.name).toBe("RICE (50 kg)");
    expect(space.getSnapshot().products).toHaveLength(1);
  });

  it("changes only the middle of a note", () => {
    const id = add();
    editProduct(space, id, { notes: "Supplier: Mama Ngozi, pays cash" });
    editProduct(space, id, { notes: "Supplier: Mama Ngozi, pays transfer" });
    expect(product(id)?.notes).toBe("Supplier: Mama Ngozi, pays transfer");
  });

  it("does not change stock", () => {
    const id = add();
    restock(space, id, 5);
    editProduct(space, id, { priceKobo: 1 });
    expect(product(id)?.stock).toBe(5);
  });

  it("rejects bad values and leaves the product as it was", () => {
    const id = add();
    expect(editProduct(space, id, { unit: " " }).ok).toBe(false);
    expect(editProduct(space, id, { priceKobo: -5 }).ok).toBe(false);
    expect(editProduct(space, id, { lowStockAt: 2.5 }).ok).toBe(false);
    expect(editProduct(space, id, { unit: "carton", priceKobo: -5 }).ok).toBe(false);
    expect(product(id)).toMatchObject({ unit: "bag", priceKobo: 150000, lowStockAt: 3 });
  });

  it("fails for a product that does not exist", () => {
    expect(editProduct(space, "missing", { unit: "x" }).ok).toBe(false);
  });
});

describe("deleteProduct", () => {
  it("removes the product from the list", () => {
    const id = add();
    expect(deleteProduct(space, id).ok).toBe(true);
    expect(space.getSnapshot().products).toHaveLength(0);
  });

  it("keeps past sales, with the name saved on each", () => {
    const id = add("Rice");
    restock(space, id, 5);
    sellProduct(space, id, 2);
    deleteProduct(space, id);
    const sales = space.getSnapshot().sales;
    expect(sales).toHaveLength(1);
    expect(sales[0]).toMatchObject({ productName: "Rice", quantity: 2 });
  });

  it("fails for a product that is already gone", () => {
    const id = add();
    deleteProduct(space, id);
    expect(deleteProduct(space, id).ok).toBe(false);
  });
});

describe("restock", () => {
  it("adds to stock, again and again", () => {
    const id = add();
    expect(restock(space, id, 10).ok).toBe(true);
    expect(restock(space, id, 5).ok).toBe(true);
    expect(product(id)?.stock).toBe(15);
  });

  it.each([0, -3, 1.5, NaN])("rejects quantity %s", (qty) => {
    const id = add();
    expect(restock(space, id, qty).ok).toBe(false);
    expect(product(id)?.stock).toBe(0);
  });

  it("fails for a product that does not exist", () => {
    expect(restock(space, "missing", 1).ok).toBe(false);
  });
});

describe("sellProduct", () => {
  it("records a sale at the current price and lowers stock", () => {
    const id = add("Rice", 150000);
    restock(space, id, 10);
    const result = sellProduct(space, id, 3, 1_700_000_000_000);
    expect(result.ok).toBe(true);
    expect(product(id)?.stock).toBe(7);
    expect(space.getSnapshot().sales).toEqual([
      {
        id: result.ok ? result.value : "",
        productId: id,
        quantity: 3,
        priceKobo: 150000,
        productName: "Rice",
        soldAt: 1_700_000_000_000,
      },
    ]);
  });

  it("keeps the price at the time of sale when the price changes later", () => {
    const id = add("Rice", 150000);
    restock(space, id, 10);
    sellProduct(space, id, 1);
    editProduct(space, id, { priceKobo: 200000 });
    sellProduct(space, id, 1);
    const prices = space.getSnapshot().sales.map((s) => s.priceKobo).sort();
    expect(prices).toEqual([150000, 200000]);
  });

  it("uses the clock only to label the sale", () => {
    const id = add();
    restock(space, id, 1);
    const before = Date.now();
    sellProduct(space, id, 1);
    const sale = space.getSnapshot().sales[0];
    expect(sale?.soldAt).toBeGreaterThanOrEqual(before);
  });

  it("allows overselling, records it, and flags the product for a stock check", () => {
    const id = add();
    restock(space, id, 2);
    const result = sellProduct(space, id, 5);
    expect(result.ok).toBe(true);
    const p = product(id);
    expect(p?.stock).toBe(-3);
    expect(p !== undefined && needsStockCheck(p)).toBe(true);
    expect(space.getSnapshot().sales).toHaveLength(1);
  });

  it("allows selling a product that was never restocked", () => {
    const id = add();
    expect(sellProduct(space, id, 1).ok).toBe(true);
    expect(product(id)?.stock).toBe(-1);
  });

  it.each([0, -1, 2.5, NaN])("rejects quantity %s and writes nothing", (qty) => {
    const id = add();
    restock(space, id, 5);
    expect(sellProduct(space, id, qty).ok).toBe(false);
    expect(product(id)?.stock).toBe(5);
    expect(space.getSnapshot().sales).toHaveLength(0);
  });

  it("fails for a deleted product and writes nothing", () => {
    const id = add();
    deleteProduct(space, id);
    expect(sellProduct(space, id, 1).ok).toBe(false);
    expect(space.getSnapshot().sales).toHaveLength(0);
  });

  it("writes the sale and the stock change in the same tick", () => {
    const id = add();
    restock(space, id, 4);
    sellProduct(space, id, 1);
    // Nothing else ran in between: both changes are visible as soon as the call returns.
    const final = space.getSnapshot();
    expect(final.sales).toHaveLength(1);
    expect(final.products[0]?.stock).toBe(3);
  });
});
