import { useCallback, useEffect, useRef, useState } from "react";
import { InstallPrompt } from "./features/install/install-prompt";
import { Package, QrCode, Receipt } from "lucide-react";
import { AppLayout, useWideScreen, type AppTab } from "./features/layout/app-layout";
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

const TABS: AppTab<Tab>[] = [
  { id: "products", label: "Products", icon: Package },
  { id: "sales", label: "Sales", icon: Receipt },
  { id: "share", label: "Share", icon: QrCode },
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
          setPhase({ name: "setup", error: "Could not open the saved shop on this device." });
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
        <NoShopBar message="No shop on this device yet" />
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
  const wide = useWideScreen();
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
    <AppLayout
      appName="Stock Book"
      tabs={TABS}
      active={tab}
      onSelect={setTab}
      topStatus={<ShopStatusBar space={space} />}
      sidebarStatus={<ShopStatusBar space={space} variant="sidebar" />}
      banner={<InstallPrompt space={space} />}
      overlay={
        toast !== null ? (
          <SaleToast
            toast={toast}
            onUndo={onUndo}
            onDismiss={dismissToast}
            placement={wide ? "column" : "screen"}
          />
        ) : null
      }
    >
      {tab === "products" && <ProductsScreen space={space} onSold={onSold} />}
      {tab === "sales" && <SalesScreen space={space} />}
      {tab === "share" && <ShareScreen spaceId={spaceId} />}
    </AppLayout>
  );
}
