import { useEffect, useState } from "react";
import { Check, PackagePlus, ShoppingCart, Trash2 } from "lucide-react";
import { useProducts, type Product } from "../../hooks/useSpace";
import type { Shop } from "../../space/open-shop";
import { deleteProduct, editProduct, restock, sellProduct, type ProductEdit } from "../sales/actions";
import { formatNaira, parseNaira, parseQuantity } from "../sales/money";
import { formatQuantity } from "../sales/units";
import { useWideScreen } from "../layout/app-layout";
import { ShopStatusBar } from "../status/status-bar";
import { CloseButton } from "../ui/close-button";

const field = "w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base";
const label = "text-sm font-semibold text-slate-800";
const action =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-green-700 px-4 text-lg font-bold text-white active:bg-green-800";
const stepper =
  "min-h-14 min-w-14 rounded-xl border-2 border-slate-300 bg-white text-2xl font-bold active:bg-slate-100";

function koboToText(kobo: number): string {
  // "₦1,250.00" becomes "1250.00", which parseNaira reads back exactly.
  return formatNaira(kobo).replace(/^₦/, "").replace(/,/g, "");
}

function parseLowStock(text: string): { ok: true; value: number } | { ok: false; error: string } {
  if (!/^\d+$/.test(text.trim())) {
    return { ok: false, error: "Low-stock level must be a whole number, 0 or more." };
  }
  return { ok: true, value: Number(text.trim()) };
}

interface Form {
  name: string;
  unit: string;
  price: string;
  lowStockAt: string;
  notes: string;
}

function formFrom(product: Product): Form {
  return {
    name: product.name,
    unit: product.unit,
    price: koboToText(product.priceKobo),
    lowStockAt: String(product.lowStockAt),
    notes: product.notes,
  };
}

export interface SoldSale {
  saleId: string;
  quantity: number;
  productName: string;
  unit: string;
}

export interface ProductSheetProps {
  space: Shop;
  productId: string;
  onClose: () => void;
  /** Called after a sale is recorded, so the app can offer Undo. */
  onSold?: ((sale: SoldSale) => void) | undefined;
}

/** Everything the trader does to one product: sell, restock, edit, delete. */
export function ProductSheet({ space, productId, onClose, onSold }: ProductSheetProps) {
  const product = useProducts(space).find((p) => p.id === productId);
  // Gone, for example deleted on another phone.
  useEffect(() => {
    if (product === undefined) onClose();
  }, [product, onClose]);

  if (product === undefined) return null;
  return <Sheet space={space} product={product} onClose={onClose} onSold={onSold} />;
}

function Sheet({
  space,
  product,
  onClose,
  onSold,
}: {
  space: Shop;
  product: Product;
  onClose: () => void;
  onSold: ProductSheetProps["onSold"];
}) {
  const wide = useWideScreen();
  const [sellQty, setSellQty] = useState("1");
  const [restockQty, setRestockQty] = useState("1");
  const [base, setBase] = useState<Form>(() => formFrom(product));
  const [form, setForm] = useState<Form>(base);
  const [errors, setErrors] = useState<{ sell?: string; restock?: string; edit?: string }>({});
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const sellParsed = parseQuantity(sellQty);
  // Stock as shown. Below zero it reads as none, since the number says nothing useful to sell from.
  const inStock = Math.max(product.stock, 0);
  const overselling = sellParsed.ok && sellParsed.value > product.stock;

  function bump(delta: number) {
    const current = sellParsed.ok ? sellParsed.value : 1;
    setSellQty(String(Math.max(1, current + delta)));
  }

  function sell() {
    setNotice(undefined);
    if (!sellParsed.ok) {
      setErrors({ sell: sellParsed.error });
      return;
    }
    const result = sellProduct(space, product.id, sellParsed.value);
    if (!result.ok) {
      setErrors({ sell: result.error });
      return;
    }
    setErrors({});
    // The toast with Undo tells the trader the sale was recorded.
    onSold?.({
      saleId: result.value,
      quantity: sellParsed.value,
      productName: product.name,
      unit: product.unit,
    });
    setSellQty("1");
  }

  function addStock() {
    setNotice(undefined);
    const qty = parseQuantity(restockQty);
    if (!qty.ok) {
      setErrors({ restock: qty.error });
      return;
    }
    const result = restock(space, product.id, qty.value);
    if (!result.ok) {
      setErrors({ restock: result.error });
      return;
    }
    setErrors({});
    setNotice(`Added ${qty.value} ${product.unit} to stock.`);
    setRestockQty("1");
  }

  function save() {
    setNotice(undefined);
    // Send only what the trader changed, so a stale copy of a field never
    // overwrites a newer change made on another phone.
    const edit: ProductEdit = {};
    if (form.name !== base.name) edit.name = form.name;
    if (form.unit !== base.unit) edit.unit = form.unit;
    if (form.price !== base.price) {
      const price = parseNaira(form.price);
      if (!price.ok) {
        setErrors({ edit: price.error });
        return;
      }
      edit.priceKobo = price.value;
    }
    if (form.lowStockAt !== base.lowStockAt) {
      const low = parseLowStock(form.lowStockAt);
      if (!low.ok) {
        setErrors({ edit: low.error });
        return;
      }
      edit.lowStockAt = low.value;
    }
    if (form.notes !== base.notes) {
      // Apply only this change on top of the notes as they are now, so edits
      // from other phones made while this sheet was open are kept.
      edit.notes = form.notes;
      edit.notesBase = base.notes;
    }
    const result = editProduct(space, product.id, edit);
    if (!result.ok) {
      setErrors({ edit: result.error });
      return;
    }
    setErrors({});
    // Show the notes as merged, so the next save starts from what is stored.
    const merged = space.collection("products").get(product.id)?.notes ?? form.notes;
    const saved = { ...form, notes: merged };
    setForm(saved);
    setBase(saved);
    setNotice("Changes saved.");
  }

  function remove() {
    const result = deleteProduct(space, product.id);
    if (!result.ok) {
      setErrors({ edit: result.error });
      return;
    }
    onClose();
  }

  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-black/40">
      {/* On narrow screens the sheet covers the status bar, so it carries its own.
          From 768px up the sidebar already shows the status. */}
      {!wide && (
        <div className="mx-auto w-full max-w-md">
          <ShopStatusBar space={space} />
        </div>
      )}
      {/* Tapping the dim area closes the sheet. Bottom sheet on narrow screens, centred panel above 640px. */}
      <div
        className="flex min-h-0 flex-1 flex-col justify-end sm:justify-center"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="mx-auto max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl sm:pb-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{product.name}</h2>
            <p className="text-base text-slate-700">
              {formatQuantity(product.stock, product.unit)} in stock ·{" "}
              {formatNaira(product.priceKobo)} each
            </p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <p aria-live="polite" className="mt-2 min-h-6 font-semibold text-green-800">
          {notice}
        </p>

        <section className="mt-2 flex flex-col gap-2" aria-label="Sell">
          <h3 className="text-lg font-bold">Sell</h3>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Fewer" className={stepper} onClick={() => bump(-1)}>
              −
            </button>
            <input
              aria-label="Quantity to sell"
              inputMode="numeric"
              value={sellQty}
              onChange={(e) => setSellQty(e.target.value)}
              className={`${field} text-center text-xl`}
            />
            <button type="button" aria-label="More" className={stepper} onClick={() => bump(1)}>
              +
            </button>
          </div>
          {overselling ? (
            <>
              <button
                type="button"
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-700 bg-amber-400 px-4 py-2 text-base font-bold leading-tight text-slate-900 active:bg-amber-500"
                onClick={sell}
              >
                <ShoppingCart aria-hidden="true" size={20} className="shrink-0" />
                Sell anyway: only {formatQuantity(inStock, product.unit)} shown in stock
              </button>
              <p className="text-sm text-amber-900">
                Another device may have stock that hasn&apos;t synced yet. The sale will be kept and
                marked Check stock.
              </p>
            </>
          ) : (
            <button type="button" className={`${action} w-full`} onClick={sell}>
              <ShoppingCart aria-hidden="true" size={22} className="shrink-0" />
              {sellParsed.ok
                ? `Sell ${sellParsed.value} for ${formatNaira(sellParsed.value * product.priceKobo)}`
                : "Sell"}
            </button>
          )}
          {errors.sell !== undefined && (
            <p role="alert" className="font-semibold text-red-800">
              {errors.sell}
            </p>
          )}
        </section>

        <section className="mt-6 flex flex-col gap-2" aria-label="Restock">
          <h3 className="text-lg font-bold">Add stock</h3>
          <div className="flex gap-2">
            <input
              aria-label="Quantity to add"
              inputMode="numeric"
              value={restockQty}
              onChange={(e) => setRestockQty(e.target.value)}
              className={`${field} text-center text-xl`}
            />
            <button type="button" className={`${action} shrink-0`} onClick={addStock}>
              <PackagePlus aria-hidden="true" size={22} className="shrink-0" />
              Add stock
            </button>
          </div>
          {errors.restock !== undefined && (
            <p role="alert" className="font-semibold text-red-800">
              {errors.restock}
            </p>
          )}
        </section>

        <section className="mt-6 flex flex-col gap-3" aria-label="Edit">
          <h3 className="text-lg font-bold">Edit product</h3>
          <label className="flex flex-col gap-1">
            <span className={label}>Name</span>
            <input value={form.name} onChange={set("name")} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>Unit (bag, carton, piece)</span>
            <input value={form.unit} onChange={set("unit")} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>Price in naira</span>
            <input
              inputMode="decimal"
              value={form.price}
              onChange={set("price")}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>Low-stock level</span>
            <input
              inputMode="numeric"
              value={form.lowStockAt}
              onChange={set("lowStockAt")}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>Notes</span>
            <textarea
              value={form.notes}
              onChange={set("notes")}
              rows={3}
              className={`${field} py-2`}
            />
          </label>
          {errors.edit !== undefined && (
            <p role="alert" className="font-semibold text-red-800">
              {errors.edit}
            </p>
          )}
          <button type="button" className={`${action} w-full`} onClick={save}>
            <Check aria-hidden="true" size={22} className="shrink-0" />
            Save changes
          </button>
        </section>

        <section className="mt-6" aria-label="Delete">
          {confirmDelete ? (
            <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
              <p className="font-semibold text-red-900">
                Delete {product.name}? Past sales stay in your sales list.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={remove}
                  className="min-h-14 flex-1 rounded-xl bg-red-700 font-bold text-white"
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-14 flex-1 rounded-xl border-2 border-slate-300 font-bold"
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-red-700 font-bold text-red-800"
            >
              <Trash2 aria-hidden="true" size={22} className="shrink-0" />
              Delete product
            </button>
          )}
        </section>
      </div>
      </div>
    </div>
  );
}
