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
const onClose = vi.fn();

beforeEach(async () => {
  onClose.mockClear();
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
  const added = addProduct(phone.space, { name: "Rice", unit: "bag", priceKobo: 125_000 });
  if (!added.ok) throw new Error(added.error);
  restock(phone.space, added.value.id, 10);
  render(<ProductSheet space={phone.space} productId={added.value.id} onClose={onClose} onSold={vi.fn()} />);
});

afterEach(async () => {
  cleanup();
  await phone.space.close();
  await closeRoom();
});

describe("ProductSheet icons", () => {
  it("closes from an X button named Close, with a hidden icon and a 48 px target", () => {
    const close = screen.getByRole("button", { name: "Close" });
    expect(close.textContent).toBe("");
    expect(close.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(close.className).toContain("min-h-12");
    expect(close.className).toContain("min-w-12");
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps each action's text as its name and hides its icon", () => {
    const sell = screen.getByRole("button", { name: /^Sell 1 for/ });
    expect(sell.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    for (const name of ["Add stock", "Save changes", "Delete product"]) {
      const button = screen.getByRole("button", { name });
      expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      expect(button.textContent).toBe(name);
    }
  });

  it("has no icon that a screen reader would announce", () => {
    expect(document.querySelectorAll("svg:not([aria-hidden='true'])")).toHaveLength(0);
  });
});
