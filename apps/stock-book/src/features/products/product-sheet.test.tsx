// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProductSheet } from "./product-sheet";
import { addProduct, restock } from "../sales/actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";
import type { FakeRoom } from "../../../../../packages/core/src/sync/fake-room";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phone: Phone;
let id: string;
const onClose = vi.fn();
const onSold = vi.fn();

function product() {
  const found = phone.space.collection("products").get(id);
  if (found === undefined) throw new Error("product missing");
  return found;
}

beforeEach(async () => {
  onClose.mockClear();
  onSold.mockClear();
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
  const added = addProduct(phone.space, { name: "Rice", unit: "bag", priceKobo: 125_000 });
  if (!added.ok) throw new Error(added.error);
  id = added.value.id;
  restock(phone.space, id, 10);
  render(<ProductSheet space={phone.space} productId={id} onClose={onClose} onSold={onSold} />);
});

afterEach(async () => {
  cleanup();
  await phone.space.close();
  await closeRoom();
});

describe("ProductSheet", () => {
  it("shows the sync status inside the sheet", () => {
    expect(screen.getByRole("status").textContent).toContain("Offline");
  });
  it.each([
    [390, true],
    [767, true],
    [768, false],
    [1280, false],
  ])("at %ipx wide, shows its own status bar: %s", (width, shown) => {
    cleanup();
    vi.stubGlobal("matchMedia", (query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query);
      return {
        matches: min !== null && width >= Number(min[1]),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    });
    try {
      render(<ProductSheet space={phone.space} productId={id} onClose={onClose} onSold={onSold} />);
      expect(screen.getByRole("dialog", { name: "Rice" })).toBeTruthy();
      expect(screen.queryByRole("status") !== null).toBe(shown);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sells with the stepper and records the sale", () => {
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Sell 3 for ₦3,750" }));
    expect(product().stock).toBe(7);
    const [sale] = phone.space.collection("sales").all();
    expect(sale).toMatchObject({ quantity: 3, priceKobo: 125_000, productName: "Rice" });
    // The toast, not the sheet, tells the trader the sale happened.
    expect(onSold).toHaveBeenCalledWith({
      saleId: sale?.id,
      quantity: 3,
      productName: "Rice",
      unit: "bag",
    });
    expect(screen.queryByText(/Stock updated/)).toBeNull();
  });

  it("caps the panel at the main content width and centres it", () => {
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("max-w-md");
    expect(dialog.className).toContain("mx-auto");
    expect(dialog.className).toContain("sm:rounded-2xl");
    // The dim area around it centres the panel above 640px.
    expect(dialog.parentElement?.className).toContain("sm:justify-center");
  });

  it("closes when the dim area is tapped, but not when the panel is", () => {
    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows the stock in words with the unit pluralised", () => {
    expect(screen.getByText(/10 bags in stock/)).toBeTruthy();
  });

  it("does not warn when the quantity is within stock", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "10" } });
    expect(screen.queryByText(/Sell anyway/)).toBeNull();
    expect(screen.getByRole("button", { name: "Sell 10 for ₦12,500" })).toBeTruthy();
  });

  it("warns before selling more than the stock shown", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "11" } });
    const button = screen.getByRole("button", {
      name: "Sell anyway: only 10 bags shown in stock",
    });
    expect(button.className).toContain("amber");
    expect(
      screen.getByText(
        "Another device may have stock that hasn't synced yet. The sale will be kept and marked Check stock.",
      ),
    ).toBeTruthy();
    // Nothing is recorded until the trader taps it.
    expect(product().stock).toBe(10);
    expect(phone.space.collection("sales").all()).toHaveLength(0);
  });

  it("still records the sale when the trader sells anyway", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sell anyway/ }));
    expect(product().stock).toBe(-1);
    expect(phone.space.collection("sales").all()).toHaveLength(1);
    expect(onSold).toHaveBeenCalledOnce();
  });

  it("says 0 are shown when stock is already below zero", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sell anyway/ }));
    // Stock is now -2. The next warning does not show a negative number.
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "1" } });
    expect(
      screen.getByRole("button", { name: "Sell anyway: only 0 bags shown in stock" }),
    ).toBeTruthy();
  });

  it("uses the singular when exactly one unit is in stock", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Sell 9 for ₦11,250" }));
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "2" } });
    expect(
      screen.getByRole("button", { name: "Sell anyway: only 1 bag shown in stock" }),
    ).toBeTruthy();
  });

  it("does not step below one", () => {
    fireEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect((screen.getByLabelText("Quantity to sell") as HTMLInputElement).value).toBe("1");
  });

  it("shows an inline error for a bad sell quantity", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Sell" }));
    expect(screen.getByRole("alert").textContent).toContain("whole number");
    expect(product().stock).toBe(10);
  });

  it("shows no red or green message after an oversale", () => {
    fireEvent.change(screen.getByLabelText("Quantity to sell"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sell anyway/ }));
    expect(product().stock).toBe(-2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/More was sold than was counted/)).toBeNull();
    expect(screen.queryByText(/Stock updated/)).toBeNull();
  });

  it("restocks", () => {
    fireEvent.change(screen.getByLabelText("Quantity to add"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stock" }));
    expect(product().stock).toBe(15);
  });

  it("rejects a bad restock quantity inline", () => {
    fireEvent.change(screen.getByLabelText("Quantity to add"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stock" }));
    expect(screen.getByRole("alert").textContent).toContain("at least 1");
    expect(product().stock).toBe(10);
  });

  it("edits unit, price, low-stock level and notes", () => {
    fireEvent.change(screen.getByLabelText("Unit (bag, carton, piece)"), {
      target: { value: "carton" },
    });
    fireEvent.change(screen.getByLabelText("Price in naira"), { target: { value: "1,300.25" } });
    fireEvent.change(screen.getByLabelText("Low-stock level"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Ask supplier" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(product()).toMatchObject({
      unit: "carton",
      priceKobo: 130_025,
      lowStockAt: 5,
      notes: "Ask supplier",
    });
  });

  it("fixes the spelling of the name", () => {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "RICE" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(product().name).toBe("RICE");
  });

  it("refuses to turn the product into a different one", () => {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Beans" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert").textContent).toContain("different product");
    expect(product().name).toBe("Rice");
  });

  it("shows an inline error for a bad price and saves nothing", () => {
    fireEvent.change(screen.getByLabelText("Price in naira"), { target: { value: "-5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(product().priceKobo).toBe(125_000);
  });

  it("asks before deleting, and can be cancelled", () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete product" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(phone.space.collection("products").get(id)).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("deletes after confirmation", () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete product" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(phone.space.collection("products").get(id)).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });
});
