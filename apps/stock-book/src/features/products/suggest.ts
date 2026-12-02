import { normalizeKey } from "@revenant/core";

/** The part of a product that suggestions need. */
export interface NamedProduct {
  id: string;
  name: string;
}

/**
 * Suggests existing products for what the trader is typing, so they pick the
 * product that already exists instead of adding a duplicate.
 *
 * Returns products whose name normalises to the same key as the typed text,
 * then products whose normalised name contains the typed text. Each group
 * keeps the order of `products`.
 */
export function suggestProducts<P extends NamedProduct>(
  typed: string,
  products: readonly P[],
): P[] {
  const key = normalizeKey(typed);
  if (key === "") return [];

  const exact: P[] = [];
  const partial: P[] = [];
  for (const product of products) {
    const productKey = normalizeKey(product.name);
    if (productKey === key) exact.push(product);
    else if (productKey.includes(key)) partial.push(product);
  }
  return [...exact, ...partial];
}
