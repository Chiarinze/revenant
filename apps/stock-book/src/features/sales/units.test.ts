import { describe, it, expect } from "vitest";
import { formatQuantity, pluralUnit } from "./units";

describe("formatQuantity", () => {
  it.each([
    [1, "bag", "1 bag"],
    [0, "bag", "0 bags"],
    [6, "bag", "6 bags"],
    [2, "carton", "2 cartons"],
    [-2, "bag", "-2 bags"],
    [-1, "bag", "-1 bag"],
  ])("%i %s", (count, unit, text) => {
    expect(formatQuantity(count, unit)).toBe(text);
  });
});

describe("pluralUnit", () => {
  it.each([
    ["box", "boxes"],
    ["bunch", "bunches"],
    ["glass", "glasses"],
    ["pack", "packs"],
    ["carry", "carries"],
    ["tray", "trays"],
  ])("%s becomes %s", (unit, plural) => {
    expect(pluralUnit(2, unit)).toBe(plural);
  });

  it("keeps short forms and words that are already plural", () => {
    expect(pluralUnit(5, "kg")).toBe("kg");
    expect(pluralUnit(5, "pairs")).toBe("pairs");
  });

  it("keeps the singular for exactly one", () => {
    expect(pluralUnit(1, "box")).toBe("box");
  });

  it("ignores spaces around the unit", () => {
    expect(pluralUnit(3, " bag ")).toBe("bags");
  });
});
