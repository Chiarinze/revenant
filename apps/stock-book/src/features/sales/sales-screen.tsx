import { useSales } from "../../hooks/useSpace";
import type { Shop } from "../../space/open-shop";
import { RecordSyncBadge } from "../status/sync-badge";
import { formatNaira } from "./money";
import { todayTotals } from "./totals";

const RECENT_LIMIT = 50;

function formatWhen(time: number): string {
  return new Date(time).toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface SalesScreenProps {
  space: Shop;
  /** The current time. Tests pass a fixed one. */
  now?: number;
}

/** Today's total and the most recent sales. Everything shown is calculated from the sales list. */
export function SalesScreen({ space, now = Date.now() }: SalesScreenProps) {
  const sales = useSales(space);
  const today = todayTotals(sales, now);
  // `soldAt` only orders the list for display. It never decides what wins.
  const recent = [...sales].sort((a, b) => b.soldAt - a.soldAt).slice(0, RECENT_LIMIT);

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="sales-title">
      <h1 id="sales-title" className="text-2xl font-bold">
        Sales
      </h1>

      <div className="rounded-xl bg-green-700 p-4 text-white">
        <p className="text-sm font-semibold">Today&apos;s total</p>
        <p className="text-3xl font-bold" data-testid="today-total">
          {formatNaira(today.totalKobo)}
        </p>
        <p className="text-base">
          {today.count} {today.count === 1 ? "sale" : "sales"} today
        </p>
      </div>

      <h2 className="text-lg font-bold">Recent sales</h2>
      {recent.length === 0 ? (
        <p className="rounded-xl bg-white p-4 text-base text-slate-700">
          No sales yet. Sell a product from the Products tab and it shows here.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {recent.map((sale) => (
            <li
              key={sale.id}
              className="flex min-h-[64px] items-center justify-between gap-3 rounded-xl border-2 border-slate-200 bg-white px-3 py-2"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-base font-bold">{sale.productName}</span>
                <span className="text-sm text-slate-700">
                  {sale.quantity} × {formatNaira(sale.priceKobo)} · {formatWhen(sale.soldAt)}
                </span>
                <span>
                  <RecordSyncBadge space={space} collection="sales" id={sale.id} />
                </span>
              </span>
              <span className="shrink-0 text-lg font-bold">
                {formatNaira(sale.quantity * sale.priceKobo)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
