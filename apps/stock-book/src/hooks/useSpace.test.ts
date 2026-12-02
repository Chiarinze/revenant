// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  usePendingCount,
  usePersisted,
  useProducts,
  useRecordStatus,
  useSales,
  useSpace,
  useSyncStatus,
} from "./useSpace";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../test-support/phones";
import type { FakeRoom } from "../../../../packages/core/src/sync/fake-room";

// Lets React know tests run inside act().
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phone: Phone;

const rice = { name: "Rice", unit: "bag", priceKobo: 100, lowStockAt: 3 };

beforeEach(async () => {
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
});

afterEach(async () => {
  await phone.space.close();
  await closeRoom();
});

describe("useSpace", () => {
  it("starts with empty collections", () => {
    const { result } = renderHook(() => useSpace(phone.space));
    expect(result.current).toEqual({ products: [], sales: [] });
  });

  it("re-renders on a local write", () => {
    const { result } = renderHook(() => useProducts(phone.space));
    expect(result.current).toHaveLength(0);
    act(() => {
      phone.space.collection("products").create(rice);
    });
    expect(result.current.map((p) => p.name)).toEqual(["Rice"]);
  });

  it("re-renders on a counter change", () => {
    const id = phone.space.collection("products").create(rice);
    const { result } = renderHook(() => useProducts(phone.space));
    expect(result.current[0]?.stock).toBe(0);
    act(() => {
      phone.space.collection("products").increment(id, "stock", 5);
    });
    expect(result.current[0]?.stock).toBe(5);
  });

  it("re-renders when sales change", () => {
    const { result } = renderHook(() => useSales(phone.space));
    act(() => {
      phone.space.collection("sales").create({
        productId: "p",
        quantity: 2,
        priceKobo: 100,
        productName: "Rice",
        soldAt: 1,
      });
    });
    expect(result.current).toHaveLength(1);
  });

  it("keeps the same snapshot between renders when nothing changed", () => {
    const { result, rerender } = renderHook(() => useSpace(phone.space));
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("usePersisted", () => {
  it("re-renders when the browser grants durable storage after the shop opened", async () => {
    let grant: (granted: boolean) => void = () => {};
    const persist = new Promise<boolean>((resolve) => {
      grant = resolve;
    });
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persist: () => persist },
    });
    let lateSpace: Phone | undefined;
    try {
      lateSpace = await openPhone(room);
      const { result } = renderHook(() => usePersisted(lateSpace!.space));
      expect(result.current).toBe(false);

      await act(async () => {
        grant(true);
        await persist;
      });
      expect(result.current).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, "storage");
      await lateSpace?.space.close();
    }
  });
});

describe("status selectors", () => {
  it("reports offline, then synced after the room confirms", () => {
    const { result } = renderHook(() => useSyncStatus(phone.space));
    expect(result.current).toBe("offline");
    act(() => {
      phone.transport.connect();
      room.deliverAll();
    });
    expect(result.current).toBe("synced");
  });

  it("marks a new record local, and counts it as waiting, until the server confirms", () => {
    const id = phone.space.collection("products").create(rice);
    const status = renderHook(() => useRecordStatus(phone.space, "products", id));
    const pending = renderHook(() => usePendingCount(phone.space));
    expect(status.result.current).toBe("local");
    expect(pending.result.current).toBe(1);

    act(() => {
      phone.transport.connect();
      room.deliverAll();
      phone.transport.requestConfirm();
      room.deliverAll();
    });
    expect(status.result.current).toBe("synced");
    expect(pending.result.current).toBe(0);
  });
});
