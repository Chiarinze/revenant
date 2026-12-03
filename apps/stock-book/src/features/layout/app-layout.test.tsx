// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Package, QrCode, Receipt } from "lucide-react";
import { AppLayout } from "./app-layout";
import { SaleToast } from "../sales/sale-toast";
import { StatusBar } from "../status/status-bar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Makes `window.matchMedia` answer "(min-width: Npx)" from a fixed window width. */
function setWidth(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min !== null && width >= Number(min[1]),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  });
}

const TABS = [
  { id: "products", label: "Products", icon: Package },
  { id: "sales", label: "Sales", icon: Receipt },
  { id: "share", label: "Share", icon: QrCode },
] as const;

function renderLayout(onSelect: (id: string) => void = () => undefined, overlay?: ReactNode) {
  return render(
    <AppLayout
      appName="Stock Book"
      tabs={TABS}
      active="sales"
      onSelect={onSelect}
      topStatus={<StatusBar status="offline" pending={2} />}
      sidebarStatus={<StatusBar status="offline" pending={2} variant="sidebar" />}
      overlay={overlay}
    >
      <p>Main content</p>
    </AppLayout>,
  );
}

/** Each tab has one hidden icon before its label, and the label is its name. */
function expectIconTabs(nav: HTMLElement, iconClass: string) {
  for (const { label } of TABS) {
    const button = within(nav).getByRole("button", { name: label });
    const svgs = button.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(button.firstElementChild).toBe(svgs[0]);
    expect(button.textContent).toBe(label);
    expect(svgs[0]?.getAttribute("class")).toContain(iconClass);
  }
}

describe("SaleToast placement", () => {
  it("is fixed to the window on narrow screens and left to the column on wide ones", () => {
    const noop = () => undefined;
    const { rerender } = render(
      <SaleToast toast={{ id: 1, text: "Sold 1 Rice." }} onUndo={noop} onDismiss={noop} />,
    );
    expect(screen.getByText("Sold 1 Rice.").parentElement?.className).toContain("fixed");
    rerender(
      <SaleToast toast={{ id: 1, text: "Sold 1 Rice." }} onUndo={noop} onDismiss={noop} placement="column" />,
    );
    const column = screen.getByText("Sold 1 Rice.").parentElement?.className ?? "";
    expect(column).not.toContain("fixed");
    expect(column).toContain("w-full");
  });
});

describe("AppLayout", () => {
  it("shows the sidebar at a wide width", () => {
    setWidth(1024);
    const onSelect = vi.fn();
    renderLayout(onSelect);
    const aside = screen.getByRole("complementary");
    expect(within(aside).getByText("Stock Book")).toBeTruthy();
    const nav = within(aside).getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Products",
      "Sales",
      "Share",
    ]);
    expect(within(nav).getByRole("button", { name: "Sales" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("button", { name: "Products" }).getAttribute("aria-current")).toBeNull();
    // Status and pending count sit in the sidebar, and there is no top bar.
    expect(within(aside).getByRole("status").textContent).toContain("Offline");
    expect(within(aside).getByText("2 waiting to sync")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("Main content")).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Share" }));
    expect(onSelect).toHaveBeenCalledWith("share");
  });

  it("puts each sidebar icon left of its label", () => {
    setWidth(1024);
    renderLayout();
    const nav = within(screen.getByRole("complementary")).getByRole("navigation", { name: "Main" });
    expectIconTabs(nav, "lucide-");
    for (const button of within(nav).getAllByRole("button")) {
      expect(button.className).toContain("items-center gap-3");
      expect(button.className).not.toContain("flex-col");
    }
    // The expected lucide icons, in tab order.
    const names = within(nav).getAllByRole("button").map((b) => b.querySelector("svg")?.getAttribute("class"));
    expect(names[0]).toContain("lucide-package");
    expect(names[1]).toContain("lucide-receipt");
    expect(names[2]).toContain("lucide-qr-code");
  });

  it("centres the overlay on the main column at a wide width", () => {
    setWidth(1024);
    renderLayout(undefined, <p>Toast here</p>);
    const holder = screen.getByTestId("column-overlay");
    expect(holder.contains(screen.getByText("Toast here"))).toBe(true);
    expect(holder.className).toContain("left-60");
    expect(holder.className).toContain("justify-center");
    expect(screen.getByRole("complementary").contains(holder)).toBe(false);
  });

  it("shows the bottom tabs at a narrow width", () => {
    setWidth(390);
    renderLayout();
    expect(screen.queryByRole("complementary")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav.className).toContain("fixed bottom-0");
    expect(within(nav).getAllByRole("button")).toHaveLength(3);
    expect(within(nav).getByRole("button", { name: "Sales" }).getAttribute("aria-current")).toBe("page");
    // The status is the bar across the top.
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("2 waiting to sync")).toBeTruthy();
    expect(screen.getByText("Main content")).toBeTruthy();
  });

  it("puts each bottom-tab icon above its label", () => {
    setWidth(390);
    renderLayout(undefined, <p>Toast here</p>);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expectIconTabs(nav, "lucide-");
    for (const button of within(nav).getAllByRole("button")) {
      expect(button.className).toContain("flex-col");
    }
    // The toast places itself on narrow screens.
    expect(screen.queryByTestId("column-overlay")).toBeNull();
    expect(screen.getByText("Toast here")).toBeTruthy();
  });

  it("uses the bottom tabs when matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    renderLayout();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
  });
});
