// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { clearShopId, getShopId, setShopId } from "./shop-store";

beforeEach(() => {
  localStorage.clear();
});

describe("shop store", () => {
  it("returns null when no shop is saved", () => {
    expect(getShopId()).toBeNull();
  });

  it("saves and reads the shop ID", () => {
    expect(setShopId("Abc123_-Abc123_-Abc123")).toBe(true);
    expect(getShopId()).toBe("Abc123_-Abc123_-Abc123");
  });

  it("replaces the saved ID", () => {
    setShopId("first-first-first-first");
    setShopId("second-second-second");
    expect(getShopId()).toBe("second-second-second");
  });

  it("clears the saved ID", () => {
    setShopId("Abc123_-Abc123_-Abc123");
    clearShopId();
    expect(getShopId()).toBeNull();
  });

  it("treats an empty stored value as no shop", () => {
    localStorage.setItem("revenant:stock-book:shop", "");
    expect(getShopId()).toBeNull();
  });

  it("does not throw when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(getShopId(blocked)).toBeNull();
    expect(setShopId("x", blocked)).toBe(false);
    expect(() => clearShopId(blocked)).not.toThrow();
  });

  it("reports that nothing was saved when there is no storage", () => {
    expect(getShopId(null)).toBeNull();
    expect(setShopId("x", null)).toBe(false);
  });
});
