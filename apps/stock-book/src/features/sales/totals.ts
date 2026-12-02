/** Default low-stock level when a product has none set. */
export const DEFAULT_LOW_STOCK_AT = 3;

export interface SaleLike {
  quantity: number;
  priceKobo: number;
  soldAt: number;
}

export interface StockLike {
  stock: number;
  lowStockAt?: number | undefined;
}

export interface TodayTotals {
  totalKobo: number;
  count: number;
}

function startOfLocalDay(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Totals for sales that happened on the device's local day of `now`.
 * Derived on every call and never stored. `soldAt` only groups sales by day
 * for display. It never decides which edit wins.
 */
export function todayTotals(sales: readonly SaleLike[], now: number): TodayTotals {
  const start = startOfLocalDay(now);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const endTime = end.getTime();

  let totalKobo = 0;
  let count = 0;
  for (const sale of sales) {
    if (sale.soldAt >= start && sale.soldAt < endTime) {
      totalKobo += sale.quantity * sale.priceKobo;
      count += 1;
    }
  }
  return { totalKobo, count };
}

/** Stock is at or below the product's low-stock level (default 3). */
export function isLowStock(product: StockLike): boolean {
  const level = product.lowStockAt ?? DEFAULT_LOW_STOCK_AT;
  return product.stock <= level;
}

/** Stock went below zero, for example two offline phones sold the last bag. */
export function needsStockCheck(product: StockLike): boolean {
  return product.stock < 0;
}
