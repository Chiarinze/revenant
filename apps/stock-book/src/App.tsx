import { useCallback, useEffect, useRef, useState } from "react";
import { InstallPrompt } from "./features/install/install-prompt";
import { ProductsScreen } from "./features/products/products-screen";
import type { SoldSale } from "./features/products/product-sheet";
import { undoSale } from "./features/sales/actions";
import { formatQuantity } from "./features/sales/units";
import { SaleToast, type ToastMessage } from "./features/sales/sale-toast";
import { SalesScreen } from "./features/sales/sales-screen";
import { SetupScreen, type OkJoinLink } from "./features/setup/setup-screen";
import { ShareScreen } from "./features/setup/share-screen";
import { NoShopBar, ShopStatusBar } from "./features/status/status-bar";
import { joinShop, startNewShop, type OpenedShop, type OpenShopOptions } from "./space/open-shop";
import { launch } from "./space/launch";

type Phase =
  | { name: "loading" }
  | { name: "setup"; error?: string | undefined }
  | { name: "shop"; opened: OpenedShop };

type Tab = "products" | "sales" | "share";

const TABS: { id: Tab; label: string }[] = [
  { id: "products", label: "Products" },
  { id: "sales", label: "Sales" },
  { id: "share", label: "Share" },
];

export interface AppProps {
  /** The page's `#...` part. Defaults to the current page. */
  hash?: string;
  /** Test-only options for opening shops, such as the sync host. */
  shopOptions?: OpenShopOptions;
}

/** Removes `#shop=...` from the address bar so a reload does not join again. */
function clearHash() {
  if (window.location.hash !== "") {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

/**
 * Chooses between setup and the shop's screens with plain state. Screens of
 * an open shop all show the sync status. Before a shop exists there is
 * nothing to sync, so the bar only says so.
 */
export function App({ hash, shopOptions = {} }: AppProps) {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  // Read once. Later changes to the prop must not reopen anything.
  const [startHash] = useState(() => hash ?? window.location.hash);
  const [options] = useState(shopOptions);

  useEffect(() => {
    let cancelled = false;
    void launch(startHash, options)
      .then((result) => {
        if (cancelled) {
          // The effect ran twice (React StrictMode in development). Release this copy.
          if (result.kind === "open") void result.opened.space.close();
          return;
        }
        clearHash();
        setPhase(
          result.kind === "open"
            ? { name: "shop", opened: result.opened }
            : { name: "setup", error: result.error },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setPhase({ name: "setup", error: "Could not open the saved shop on this phone." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [startHash, options]);

  const start = useCallback(async () => {
    const opened = await startNewShop(options);
    setPhase({ name: "shop", opened });
  }, [options]);

  const join = useCallback(
    async (link: OkJoinLink) => {
      const opened = await joinShop(link, options);
      setPhase({ name: "shop", opened });
    },
    [options],
  );

  if (phase.name === "loading") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <NoShopBar message="Opening your shop…" />
      </div>
    );
  }

  if (phase.name === "setup") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <NoShopBar message="No shop on this phone yet" />
        <main className="flex-1">
          <SetupScreen onStart={start} onJoin={join} error={phase.error} />
        </main>
      </div>
    );
  }

  return <ShopShell opened={phase.opened} />;
}

/** The screens of an open shop, with tabs, the status bar and the sale toast. */
function ShopShell({ opened }: { opened: OpenedShop }) {
  const { space, spaceId } = opened;
  const [tab, setTab] = useState<Tab>("products");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const nextToastId = useRef(1);

  const show = useCallback((text: string, saleId?: string) => {
    const id = nextToastId.current++;
    setToast(saleId === undefined ? { id, text } : { id, text, saleId });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

  const onSold = useCallback(
    (sale: SoldSale) =>
      show(
        `Sold ${formatQuantity(sale.quantity, sale.unit)} of ${sale.productName}.`,
        sale.saleId,
      ),
    [show],
  );

  const onUndo = useCallback(
    (saleId: string) => {
      const result = undoSale(space, saleId);
      show(result.ok ? "Sale undone." : result.error);
    },
    [space, show],
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <ShopStatusBar space={space} />
      <InstallPrompt space={space} />
      <main className="flex-1 pb-24">
        {tab === "products" && <ProductsScreen space={space} onSold={onSold} />}
        {tab === "sales" && <SalesScreen space={space} />}
        {tab === "share" && <ShareScreen spaceId={spaceId} />}
      </main>
      {toast !== null && <SaleToast toast={toast} onUndo={onUndo} onDismiss={dismissToast} />}
      <nav
        aria-label="Main"
        className="fixed bottom-0 left-1/2 z-10 grid w-full max-w-md -translate-x-1/2 grid-cols-3 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
            className={`min-h-16 text-base font-bold ${
              tab === id ? "bg-green-50 text-green-800 underline underline-offset-4" : "text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
