/**
 * Stock actions. Each one checks the input, then calls core. No merge logic
 * lives here: counters, natural keys and text merging come from the schema.
 */
import { normalizeKey } from "@revenant/core";
import type { Shop } from "../../space/open-shop";
import { rebaseChange, type TextChange } from "./text-edit";
import {
  validatePriceKobo,
  validateQuantity,
  type Result,
} from "./money";
import { DEFAULT_LOW_STOCK_AT } from "./totals";

export interface NewProduct {
  name: string;
  unit: string;
  priceKobo: number;
  /** Defaults to 3. */
  lowStockAt?: number;
}

export interface ProductEdit {
  /** Must name the same product (same letters, ignoring case, spaces and accents). */
  name?: string;
  unit?: string;
  priceKobo?: number;
  lowStockAt?: number;
  /** The notes the person wants. */
  notes?: string;
  /**
   * The notes text the person started editing from. When given, only the
   * change from this text to `notes` is applied, on top of the current notes,
   * so edits other phones made in the meantime are kept. When left out,
   * `notes` is compared with the current notes.
   */
  notesBase?: string;
}

export interface AddedProduct {
  id: string;
  /** `true` when a product with the same name already existed. Its fields were kept. */
  existed: boolean;
}

function fail<T>(error: string): Result<T> {
  return { ok: false, error };
}

function validateLowStockAt(level: number): Result<number> {
  if (!Number.isSafeInteger(level) || level < 0) {
    return fail("Low-stock level must be a whole number, 0 or more.");
  }
  return { ok: true, value: level };
}

function validateName(name: string): Result<string> {
  const trimmed = name.trim();
  if (trimmed === "") return fail("Enter a product name.");
  // A name with no letters or digits cannot be turned into a product key.
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return fail("The name needs at least one letter or number.");
  return { ok: true, value: trimmed };
}

function validateUnit(unit: string): Result<string> {
  const trimmed = unit.trim();
  return trimmed === "" ? fail("Enter a unit, for example bag or carton.") : { ok: true, value: trimmed };
}

/** Adds a product. If the name matches an existing product, that one is returned unchanged. */
export function addProduct(space: Shop, input: NewProduct): Result<AddedProduct> {
  const name = validateName(input.name);
  if (!name.ok) return name;
  const unit = validateUnit(input.unit);
  if (!unit.ok) return unit;
  const price = validatePriceKobo(input.priceKobo);
  if (!price.ok) return price;
  const low = validateLowStockAt(input.lowStockAt ?? DEFAULT_LOW_STOCK_AT);
  if (!low.ok) return low;

  const products = space.collection("products");
  const before = new Set(products.all().map((p) => p.id));
  const id = products.create({
    name: name.value,
    unit: unit.value,
    priceKobo: price.value,
    lowStockAt: low.value,
  });
  if (before.has(id)) return { ok: true, value: { id, existed: true } };

  // The product is new, or it is a deleted product with the same name that
  // `create` just brought back with its old values. Make it match what was typed.
  const current = products.get(id);
  if (current !== undefined) {
    const patch: { name?: string; unit?: string; priceKobo?: number; lowStockAt?: number } = {};
    if (current.name !== name.value) patch.name = name.value;
    if (current.unit !== unit.value) patch.unit = unit.value;
    if (current.priceKobo !== price.value) patch.priceKobo = price.value;
    if (current.lowStockAt !== low.value) patch.lowStockAt = low.value;
    if (Object.keys(patch).length > 0) products.update(id, patch);

    // Start again from zero. Counting back by what is there now, instead of
    // overwriting, keeps restocks made on other phones in the meantime.
    // At exactly 0 there is nothing to count back, and core rejects an amount of 0.
    if (current.stock > 0) products.decrement(id, "stock", current.stock);
    else if (current.stock < 0) products.increment(id, "stock", -current.stock);

    // Notes belonged to the old product. Delete exactly what is there now, so
    // text another phone adds in the meantime is kept.
    if (current.notes.length > 0) {
      products.editText(id, "notes", { index: 0, delete: current.notes.length });
    }
  }
  return { ok: true, value: { id, existed: false } };
}

/** Changes a product's unit, price, low-stock level, notes, or the spelling of its name. */
export function editProduct(space: Shop, id: string, edit: ProductEdit): Result<void> {
  const products = space.collection("products");
  const product = products.get(id);
  if (product === undefined) return fail("This product no longer exists.");

  const patch: {
    name?: string;
    unit?: string;
    priceKobo?: number;
    lowStockAt?: number;
  } = {};

  if (edit.name !== undefined) {
    const name = validateName(edit.name);
    if (!name.ok) return name;
    // The product's identity is its normalised name, so only a respelling that
    // keeps the same key is an edit. Anything else is a different product.
    if (normalizeKey(name.value) !== normalizeKey(product.name)) {
      return fail("That is a different product name. Add it as a new product instead.");
    }
    if (name.value !== product.name) patch.name = name.value;
  }
  if (edit.unit !== undefined) {
    const unit = validateUnit(edit.unit);
    if (!unit.ok) return unit;
    patch.unit = unit.value;
  }
  if (edit.priceKobo !== undefined) {
    const price = validatePriceKobo(edit.priceKobo);
    if (!price.ok) return price;
    patch.priceKobo = price.value;
  }
  if (edit.lowStockAt !== undefined) {
    const low = validateLowStockAt(edit.lowStockAt);
    if (!low.ok) return low;
    patch.lowStockAt = low.value;
  }

  // Work out the notes change before writing anything, so a conflict leaves
  // the product untouched.
  let notesChange: TextChange | null = null;
  if (edit.notes !== undefined) {
    // Replace only the part that changed. Text another device edited elsewhere
    // in the note is never deleted and retyped, so both edits survive.
    const rebased = rebaseChange(edit.notesBase ?? product.notes, edit.notes, product.notes);
    if (!rebased.ok) {
      return fail(
        "Another device changed these notes at the same spot. Your text is still here. " +
          "Copy it, close this sheet, and edit the notes again.",
      );
    }
    notesChange = rebased.change;
  }

  if (Object.keys(patch).length > 0) {
    products.update(id, patch);
  }
  if (notesChange !== null) products.editText(id, "notes", notesChange);
  return { ok: true, value: undefined };
}

/** Deletes a product. Its past sales stay, with the name saved on each sale. */
export function deleteProduct(space: Shop, id: string): Result<void> {
  const products = space.collection("products");
  if (products.get(id) === undefined) return fail("This product no longer exists.");
  products.remove(id);
  return { ok: true, value: undefined };
}

/** Adds `quantity` to a product's stock. */
export function restock(space: Shop, productId: string, quantity: number): Result<void> {
  const qty = validateQuantity(quantity);
  if (!qty.ok) return qty;
  const products = space.collection("products");
  if (products.get(productId) === undefined) return fail("This product no longer exists.");
  products.increment(productId, "stock", qty.value);
  return { ok: true, value: undefined };
}

/**
 * Records a sale at the product's current price and lowers its stock, in the
 * same tick. Selling more than is in stock is allowed and recorded: another
 * phone may have sold the same bags while this one was offline.
 * `now` only labels the sale for display. It never decides what wins.
 */
export function sellProduct(
  space: Shop,
  productId: string,
  quantity: number,
  now: number = Date.now(),
): Result<string> {
  const qty = validateQuantity(quantity);
  if (!qty.ok) return qty;
  const products = space.collection("products");
  const product = products.get(productId);
  if (product === undefined) return fail("This product no longer exists.");

  // Everything is checked above. The sale and the stock change are one update
  // and one pending change, so no device sees one without the other.
  const saleId = space.transact(() => {
    const id = space.collection("sales").create({
      productId,
      quantity: qty.value,
      priceKobo: product.priceKobo,
      productName: product.name,
      soldAt: now,
    });
    products.decrement(productId, "stock", qty.value);
    return id;
  });
  return { ok: true, value: saleId };
}

/**
 * Takes back a sale: removes the sale record and adds its quantity back to the
 * product's stock with `increment`. Adding back, instead of setting stock,
 * keeps restocks and sales other phones made in the meantime. If the product
 * has since been deleted, only the sale is removed.
 */
export function undoSale(space: Shop, saleId: string): Result<void> {
  const sales = space.collection("sales");
  const sale = sales.get(saleId);
  if (sale === undefined) return fail("This sale was already removed.");
  const products = space.collection("products");
  // Checked before writing. Removing the sale and adding the stock back are one change.
  const productExists = products.get(sale.productId) !== undefined;
  space.transact(() => {
    sales.remove(saleId);
    if (productExists) products.increment(sale.productId, "stock", sale.quantity);
  });
  return { ok: true, value: undefined };
}
