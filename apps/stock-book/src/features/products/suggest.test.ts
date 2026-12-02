import { describe, it, expect } from "vitest";
import { suggestProducts } from "./suggest";

const products = [
  { id: "1", name: "Rice (50 kg)" },
  { id: "2", name: "Brown Rice" },
  { id: "3", name: "Garri" },
  { id: "4", name: "rice 50kg" },
  { id: "5", name: "Ògì" },
];

const names = (list: { name: string }[]) => list.map((p) => p.name);

describe("suggestProducts", () => {
  it("returns nothing for empty or blank input", () => {
    expect(suggestProducts("", products)).toEqual([]);
    expect(suggestProducts("   ", products)).toEqual([]);
  });

  it("returns nothing when the text has no letters or digits", () => {
    expect(suggestProducts("!!!", products)).toEqual([]);
  });

  it("ignores case", () => {
    expect(names(suggestProducts("GARRI", products))).toEqual(["Garri"]);
  });

  it("ignores spacing and punctuation", () => {
    expect(names(suggestProducts("rice50kg", products))).toEqual([
      "Rice (50 kg)",
      "rice 50kg",
    ]);
  });

  it("ignores tone marks", () => {
    expect(names(suggestProducts("ogi", products))).toEqual(["Ògì"]);
  });

  it("matches partial text", () => {
    expect(names(suggestProducts("gar", products))).toEqual(["Garri"]);
  });

  it("keeps the list order among partial matches", () => {
    expect(names(suggestProducts("rice", products))).toEqual([
      "Rice (50 kg)",
      "Brown Rice",
      "rice 50kg",
    ]);
  });

  it("lists exact matches first when a partial match comes earlier in the list", () => {
    const list = [
      { id: "a", name: "Brown Rice" },
      { id: "b", name: "Rice" },
    ];
    expect(names(suggestProducts("rice", list))).toEqual(["Rice", "Brown Rice"]);
  });

  it("returns nothing when no product matches", () => {
    expect(suggestProducts("yam", products)).toEqual([]);
  });

  it("keeps extra fields on the products", () => {
    const list = [{ id: "a", name: "Rice", stock: 4 }];
    expect(suggestProducts("rice", list)[0]?.stock).toBe(4);
  });
});
