import { useCallback, useState } from "react";
import { Check } from "lucide-react";
import { normalizeKey } from "@revenant/core";
import { useProducts, type Product } from "../../hooks/useSpace";
import type { Shop } from "../../space/open-shop";
import { addProduct } from "../sales/actions";
import { formatNaira, parseNaira } from "../sales/money";
import { isLowStock, needsStockCheck } from "../sales/totals";
import { RecordSyncBadge } from "../status/sync-badge";
import { pluralUnit } from "../sales/units";
import { ProductSheet, type ProductSheetProps } from "./product-sheet";
import { suggestProducts } from "./suggest";

const field = "w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base";

function ProductRow({ space, product, onOpen }: { space: Shop; product: Product; onOpen: () => void }) {
  const check = needsStockCheck(product);
  const low = !check && isLowStock(product);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-left active:bg-slate-50"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-lg font-bold">{product.name}</span>
          <span className="text-sm text-slate-700">{formatNaira(product.priceKobo)} per {product.unit}</span>
          <span className="flex flex-wrap items-center gap-1">
            {check && (
              <span className="rounded-full bg-red-100 px-2 text-xs font-bold text-red-900">
                Check stock
              </span>
            )}
            {low && (
              <span className="rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-900">
                Low stock
              </span>
            )}
            <RecordSyncBadge space={space} collection="products" id={product.id} />
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`block text-2xl font-bold ${check ? "text-red-800" : ""}`}>
            {product.stock}
          </span>
          <span className="block text-sm text-slate-700">
            {pluralUnit(product.stock, product.unit)}
          </span>
        </span>
      </button>
    </li>
  );
}

function AddForm({
  space,
  name,
  onAdded,
  onCancel,
}: {
  space: Shop;
  name: string;
  onAdded: (id: string) => void;
  onCancel: () => void;
}) {
  const [unit, setUnit] = useState("piece");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  function save() {
    const parsed = parseNaira(price);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const result = addProduct(space, { name, unit, priceKobo: parsed.value });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onAdded(result.value.id);
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-green-700 bg-green-50 p-3">
      <p className="text-lg font-bold">New product: {name.trim()}</p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Unit (bag, carton, piece)</span>
        <input value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Selling price in naira</span>
        <input
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={field}
        />
      </label>
      {error !== undefined && (
        <p role="alert" className="font-semibold text-red-800">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={save}
          className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-green-700 text-lg font-bold text-white"
        >
          <Check aria-hidden="true" size={22} className="shrink-0" />
          Save product
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-14 flex-1 rounded-xl border-2 border-slate-300 bg-white text-lg font-bold"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The product list. The search box doubles as the add box. */
export function ProductsScreen({
  space,
  onSold,
}: {
  space: Shop;
  onSold?: ProductSheetProps["onSold"];
}) {
  const products = useProducts(space);
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const closeSheet = useCallback(() => setSelected(null), []);

  const key = normalizeKey(typed);
  const searching = key !== "";
  const shown = searching
    ? suggestProducts(typed, products)
    : [...products].sort((a, b) => a.name.localeCompare(b.name));
  const exact = searching ? shown.find((p) => normalizeKey(p.name) === key) : undefined;

  return (
    <section className="flex flex-col gap-3 px-4 py-4" aria-labelledby="products-title">
      <h1 id="products-title" className="text-2xl font-bold">
        Products
      </h1>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Search or add a product</span>
        <input
          type="search"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setAdding(false);
          }}
          placeholder="Type a name, for example Rice"
          autoComplete="off"
          className={field}
        />
      </label>

      {searching && exact !== undefined && (
        <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
          &ldquo;{exact.name}&rdquo; is already in your list. Tap it below instead of adding it
          again.
        </p>
      )}

      {searching && exact === undefined && !adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="min-h-14 w-full rounded-xl bg-green-700 px-4 text-lg font-bold text-white"
        >
          Add &ldquo;{typed.trim()}&rdquo; as a new product
        </button>
      )}

      {searching && exact === undefined && adding && (
        <AddForm
          space={space}
          name={typed}
          onCancel={() => setAdding(false)}
          onAdded={(id) => {
            setTyped("");
            setAdding(false);
            setSelected(id);
          }}
        />
      )}

      {searching && shown.length > 0 && exact === undefined && (
        <p className="text-sm font-semibold text-slate-700">Similar products you already have:</p>
      )}

      {products.length === 0 && !searching ? (
        <p className="rounded-xl bg-white p-4 text-base text-slate-700">
          No products yet. Type a name above to add your first product.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {shown.map((product) => (
            <ProductRow
              key={product.id}
              space={space}
              product={product}
              onOpen={() => setSelected(product.id)}
            />
          ))}
        </ul>
      )}

      {selected !== null && (
        <ProductSheet
          key={selected}
          space={space}
          productId={selected}
          onClose={closeSheet}
          onSold={onSold}
        />
      )}
    </section>
  );
}
