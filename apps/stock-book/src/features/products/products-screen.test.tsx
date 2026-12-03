// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ProductsScreen } from "./products-screen";
import { addProduct, restock, sellProduct } from "../sales/actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";
import type { FakeRoom } from "../../../../../packages/core/src/sync/fake-room";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phone: Phone;

beforeEach(async () => {
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
});

afterEach(async () => {
  cleanup();
  await phone.space.close();
  await closeRoom();
});

function seed(name: string, priceKobo = 100_000): string {
  const result = addProduct(phone.space, { name, unit: "bag", priceKobo });
  if (!result.ok) throw new Error(result.error);
  return result.value.id;
}

describe("ProductsScreen", () => {
  it("invites the trader to add a first product", () => {
    render(<ProductsScreen space={phone.space} />);
    expect(screen.getByText(/No products yet/)).toBeTruthy();
  });

  it("adds a product from the search box", () => {
    render(<ProductsScreen space={phone.space} />);
    fireEvent.change(screen.getByLabelText("Search or add a product"), {
      target: { value: "Rice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add .Rice. as a new product/ }));
    fireEvent.change(screen.getByLabelText("Unit (bag, carton, piece)"), {
      target: { value: "bag" },
    });
    fireEvent.change(screen.getByLabelText("Selling price in naira"), {
      target: { value: "1250.50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));

    const [product] = phone.space.collection("products").all();
    expect(product).toMatchObject({ name: "Rice", unit: "bag", priceKobo: 125_050 });
    // The product sheet opens so the trader can add stock straight away.
    expect(screen.getByRole("dialog", { name: "Rice" })).toBeTruthy();
  });

  it("shows an inline error for a bad price", () => {
    render(<ProductsScreen space={phone.space} />);
    fireEvent.change(screen.getByLabelText("Search or add a product"), {
      target: { value: "Beans" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add .Beans. as a new product/ }));
    fireEvent.change(screen.getByLabelText("Selling price in naira"), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(screen.getByRole("alert").textContent).toContain("Use numbers only");
    expect(phone.space.collection("products").all()).toHaveLength(0);
  });

  it("suggests existing products and does not offer to add a duplicate", () => {
    seed("Rice");
    seed("Rice (local)");
    seed("Beans");
    render(<ProductsScreen space={phone.space} />);
    fireEvent.change(screen.getByLabelText("Search or add a product"), {
      target: { value: "  rice " },
    });
    expect(screen.getByText(/already in your list/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /as a new product/ })).toBeNull();
    expect(screen.getByText("Rice (local)")).toBeTruthy();
    expect(screen.queryByText("Beans")).toBeNull();
  });

  it("suggests partial matches while still offering to add", () => {
    seed("Brown beans");
    render(<ProductsScreen space={phone.space} />);
    fireEvent.change(screen.getByLabelText("Search or add a product"), {
      target: { value: "beans" },
    });
    expect(screen.getByText("Similar products you already have:")).toBeTruthy();
    expect(screen.getByText("Brown beans")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Add .beans. as a new product/ })).toBeTruthy();
  });

  it("shows stock, unit and price on each row", () => {
    const id = seed("Rice", 125_000);
    act(() => void restock(phone.space, id, 10));
    render(<ProductsScreen space={phone.space} />);
    const row = screen.getByRole("button", { name: /Rice/ });
    expect(within(row).getByText("10")).toBeTruthy();
    expect(within(row).getByText("₦1,250 per bag")).toBeTruthy();
    expect(within(row).getByText("bags")).toBeTruthy();
  });

  it("marks low stock", () => {
    const id = seed("Rice");
    act(() => void restock(phone.space, id, 3));
    render(<ProductsScreen space={phone.space} />);
    expect(screen.getByText("Low stock")).toBeTruthy();
    expect(screen.queryByText("Check stock")).toBeNull();
  });

  it("marks oversold products as 'Check stock'", () => {
    const id = seed("Rice");
    act(() => void sellProduct(phone.space, id, 2));
    render(<ProductsScreen space={phone.space} />);
    expect(screen.getByText("Check stock")).toBeTruthy();
    expect(screen.queryByText("Low stock")).toBeNull();
  });

  it("uses the singular unit for one and the plural for none", () => {
    const one = seed("Rice");
    seed("Beans");
    act(() => void restock(phone.space, one, 1));
    render(<ProductsScreen space={phone.space} />);
    expect(within(screen.getByRole("button", { name: /Rice/ })).getByText("bag")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: /Beans/ })).getByText("bags")).toBeTruthy();
  });

  it("shows no badges for well-stocked products", () => {
    const id = seed("Rice");
    act(() => void restock(phone.space, id, 50));
    render(<ProductsScreen space={phone.space} />);
    expect(screen.queryByText("Low stock")).toBeNull();
    expect(screen.queryByText("Check stock")).toBeNull();
  });

  it("shows 'on this device' on a row while offline", () => {
    seed("Rice");
    render(<ProductsScreen space={phone.space} />);
    expect(screen.getByText("on this device")).toBeTruthy();
  });
});
