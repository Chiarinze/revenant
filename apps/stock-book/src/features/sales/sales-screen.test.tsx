// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SalesScreen } from "./sales-screen";
import { addProduct, restock, sellProduct } from "./actions";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../../test-support/phones";
import type { FakeRoom } from "../../../../../packages/core/src/sync/fake-room";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phone: Phone;
let id: string;

const NOW = new Date(2026, 11, 2, 14, 0, 0).getTime();
const YESTERDAY = new Date(2026, 11, 1, 14, 0, 0).getTime();

beforeEach(async () => {
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
  const added = addProduct(phone.space, { name: "Rice", unit: "bag", priceKobo: 125_000 });
  if (!added.ok) throw new Error(added.error);
  id = added.value.id;
  restock(phone.space, id, 100);
});

afterEach(async () => {
  cleanup();
  await phone.space.close();
  await closeRoom();
});

describe("SalesScreen", () => {
  it("shows zero and an empty message with no sales", () => {
    render(<SalesScreen space={phone.space} now={NOW} />);
    expect(screen.getByTestId("today-total").textContent).toBe("₦0");
    expect(screen.getByText("0 sales today")).toBeTruthy();
    expect(screen.getByText(/No sales yet/)).toBeTruthy();
  });

  it("totals only today's sales", () => {
    sellProduct(phone.space, id, 2, NOW);
    sellProduct(phone.space, id, 1, NOW - 1000);
    sellProduct(phone.space, id, 5, YESTERDAY);
    render(<SalesScreen space={phone.space} now={NOW} />);
    expect(screen.getByTestId("today-total").textContent).toBe("₦3,750");
    expect(screen.getByText("2 sales today")).toBeTruthy();
  });

  it("lists recent sales with their name, amount and sync badge", () => {
    sellProduct(phone.space, id, 2, NOW);
    render(<SalesScreen space={phone.space} now={NOW} />);
    expect(screen.getByText("Rice")).toBeTruthy();
    // Once in the day's total, once on the sale's row.
    expect(screen.getAllByText("₦2,500")).toHaveLength(2);
    expect(screen.getByText("on this device")).toBeTruthy();
  });

  it("keeps showing sales of a deleted product", () => {
    sellProduct(phone.space, id, 1, NOW);
    phone.space.collection("products").remove(id);
    render(<SalesScreen space={phone.space} now={NOW} />);
    expect(screen.getByText("Rice")).toBeTruthy();
  });
});
