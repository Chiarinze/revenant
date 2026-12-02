/**
 * Money helpers. Money is always whole kobo (₦1 = 100 kobo), so sums are
 * exact. Nothing here multiplies or divides by a fractional number.
 */

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const KOBO_PER_NAIRA = 100;

/**
 * Formats whole kobo as naira. Whole-naira amounts have no decimals
 * (5000000 becomes `₦50,000`). Any kobo keeps two digits (5000050 becomes
 * `₦50,000.50`).
 */
export function formatNaira(kobo: number): string {
  if (!Number.isSafeInteger(kobo)) {
    throw new Error(`formatNaira: ${kobo} is not a whole number of kobo`);
  }
  const negative = kobo < 0;
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / KOBO_PER_NAIRA);
  const fraction = abs % KOBO_PER_NAIRA;
  const grouped = String(naira).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const decimals = fraction === 0 ? "" : `.${String(fraction).padStart(2, "0")}`;
  return `${negative ? "-" : ""}₦${grouped}${decimals}`;
}

/**
 * Reads what a person types as a naira amount and returns whole kobo.
 * Accepts `1250`, `1,250`, `1250.5`, `₦1,250.00`. Rejects negatives, more
 * than two decimals, letters and anything too large to add exactly.
 */
export function parseNaira(input: string): Result<number> {
  const cleaned = input.trim().replace(/^₦/, "").replace(/,/g, "").trim();
  if (cleaned === "") {
    return { ok: false, error: "Enter an amount." };
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (match === null) {
    return {
      ok: false,
      error: "Use numbers only, with at most two digits after the point.",
    };
  }
  const nairaPart = match[1] ?? "0";
  const fractionPart = (match[2] ?? "").padEnd(2, "0");
  // Joining digit strings keeps every kobo exact. No floating-point maths.
  const kobo = Number(`${nairaPart}${fractionPart}`);
  if (!Number.isSafeInteger(kobo)) {
    return { ok: false, error: "That amount is too large." };
  }
  return { ok: true, value: kobo };
}

/** A quantity is a whole number of at least 1. */
export function validateQuantity(quantity: number): Result<number> {
  if (!Number.isSafeInteger(quantity)) {
    return { ok: false, error: "Quantity must be a whole number." };
  }
  if (quantity < 1) {
    return { ok: false, error: "Quantity must be at least 1." };
  }
  return { ok: true, value: quantity };
}

/** A price is a whole number of kobo, zero or more. */
export function validatePriceKobo(priceKobo: number): Result<number> {
  if (!Number.isSafeInteger(priceKobo)) {
    return { ok: false, error: "Price must be a whole number of kobo." };
  }
  if (priceKobo < 0) {
    return { ok: false, error: "Price cannot be negative." };
  }
  return { ok: true, value: priceKobo };
}

/** Reads typed text as a whole-number quantity (for example from an input box). */
export function parseQuantity(input: string): Result<number> {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: "Quantity must be a whole number." };
  }
  return validateQuantity(Number(trimmed));
}
