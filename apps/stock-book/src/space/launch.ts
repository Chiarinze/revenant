import { joinShop, openSavedShop, type OpenedShop, type OpenShopOptions } from "./open-shop";
import { parseJoinLink } from "./join-link";

export type Launch =
  | { kind: "open"; opened: OpenedShop }
  | { kind: "setup"; error?: string };

/**
 * Decides what the app shows on launch. A join link (`#shop=<id>`) joins that
 * shop. A bad join link goes to setup with the reason. With no link, the shop
 * saved on this phone opens straight away. None of this waits for the network.
 */
export async function launch(hash: string, options: OpenShopOptions = {}): Promise<Launch> {
  if (hash.includes("shop=")) {
    const link = parseJoinLink(hash);
    if (!link.ok) return { kind: "setup", error: link.reason };
    return { kind: "open", opened: await joinShop(link, options) };
  }
  const saved = await openSavedShop(options);
  return saved === null ? { kind: "setup" } : { kind: "open", opened: saved };
}
