// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { App } from "./App";
import { setShopId } from "./space/shop-store";
import { resetIndexedDb } from "./test-support/phones";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Nothing listens here, so the app is offline for the whole test.
const offline = { shopOptions: { host: "127.0.0.1:1" } };

beforeEach(() => {
  localStorage.clear();
  resetIndexedDb();
});

afterEach(cleanup);

describe("App", () => {
  it("shows setup with no sync status when there is no shop", async () => {
    render(<App hash="" {...offline} />);
    expect(await screen.findByRole("button", { name: "Start a new shop" })).toBeTruthy();
    expect(screen.getByText("No shop on this device yet")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Offline")).toBeNull();
    expect(screen.queryByText(/waiting to sync/)).toBeNull();
  });

  it("offers Undo after a sale and takes the sale back", async () => {
    setShopId(generateSpaceId());
    render(<App hash="" {...offline} />);
    fireEvent.change(await screen.findByLabelText("Search or add a product"), {
      target: { value: "Rice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /as a new product/ }));
    fireEvent.change(screen.getByLabelText("Selling price in naira"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    await screen.findByRole("dialog", { name: "Rice" });
    fireEvent.change(screen.getByLabelText("Quantity to add"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stock" }));
    expect(screen.getByText(/5 pieces in stock/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sell 2/ }));
    expect(screen.getByText("Sold 2 pieces of Rice.")).toBeTruthy();
    expect(screen.getByText(/3 pieces in stock/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Sale undone.")).toBeTruthy();
    expect(screen.getByText(/5 pieces in stock/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();

    // One unit uses the singular.
    fireEvent.click(screen.getByRole("button", { name: /^Sell 1/ }));
    expect(screen.getByText("Sold 1 piece of Rice.")).toBeTruthy();
  });

  it("opens the saved shop without network and keeps the status bar", async () => {
    setShopId(generateSpaceId());
    render(<App hash="" {...offline} />);
    expect(await screen.findByRole("heading", { name: "Products" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Offline|Connecting/);
    expect(screen.getByRole("status").textContent).toContain("waiting to sync");
  });

  it("starts a new shop and remembers it", async () => {
    render(<App hash="" {...offline} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start a new shop" }));
    expect(await screen.findByRole("heading", { name: "Products" })).toBeTruthy();
    expect(localStorage.length).toBe(1);
  });

  it("joins the shop in the launch link", async () => {
    const id = generateSpaceId();
    render(<App hash={`#shop=${id}`} {...offline} />);
    expect(await screen.findByRole("heading", { name: "Products" })).toBeTruthy();
    expect([...Array(localStorage.length).keys()].map((i) => localStorage.getItem(localStorage.key(i) ?? ""))).toContain(id);
  });

  it("explains a bad launch link and offers to start or join again", async () => {
    render(<App hash="#shop=bad" {...offline} />);
    expect((await screen.findByRole("alert")).textContent).toContain("shop code looks wrong");
    expect(screen.getByRole("button", { name: "Start a new shop" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join this shop" })).toBeTruthy();
  });

  it("moves between screens and shows the status on each", async () => {
    setShopId(generateSpaceId());
    render(<App hash="" {...offline} />);
    await screen.findByRole("heading", { name: "Products" });

    for (const [tab, heading] of [
      ["Sales", "Sales"],
      ["Share", "Add another device"],
      ["Products", "Products"],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
      await waitFor(() => expect(screen.getByRole("heading", { name: heading })).toBeTruthy());
      expect(screen.getByRole("status").textContent).toMatch(/Offline|Connecting/);
    }
  });

  it("keeps the status bar visible with the product sheet open", async () => {
    setShopId(generateSpaceId());
    render(<App hash="" {...offline} />);
    fireEvent.change(await screen.findByLabelText("Search or add a product"), {
      target: { value: "Rice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /as a new product/ }));
    fireEvent.change(screen.getByLabelText("Selling price in naira"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(await screen.findByRole("dialog", { name: "Rice" })).toBeTruthy();
    expect(screen.getAllByRole("status").length).toBeGreaterThanOrEqual(2);
  });
});
