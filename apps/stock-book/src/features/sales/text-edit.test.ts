import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { changedMiddle } from "./text-edit";

function apply(oldText: string, change: { index: number; delete: number; insert: string }): string {
  return oldText.slice(0, change.index) + change.insert + oldText.slice(change.index + change.delete);
}

describe("changedMiddle", () => {
  it("returns null for equal texts", () => {
    expect(changedMiddle("same", "same")).toBeNull();
    expect(changedMiddle("", "")).toBeNull();
  });

  it("finds a change in the middle", () => {
    expect(changedMiddle("pays cash today", "pays transfer today")).toEqual({
      index: 5,
      delete: 4,
      insert: "transfer",
    });
  });

  it("finds an insertion", () => {
    expect(changedMiddle("ab", "aXb")).toEqual({ index: 1, delete: 0, insert: "X" });
  });

  it("finds a deletion", () => {
    expect(changedMiddle("aXb", "ab")).toEqual({ index: 1, delete: 1, insert: "" });
  });

  it("handles an empty old text and an empty new text", () => {
    expect(changedMiddle("", "new")).toEqual({ index: 0, delete: 0, insert: "new" });
    expect(changedMiddle("old", "")).toEqual({ index: 0, delete: 3, insert: "" });
  });

  it("does not let the prefix and suffix overlap on repeated characters", () => {
    expect(changedMiddle("aa", "aaa")).toEqual({ index: 2, delete: 0, insert: "a" });
    expect(apply("aa", changedMiddle("aa", "aaa")!)).toBe("aaa");
  });

  it("does not split a character made of two units", () => {
    const change = changedMiddle("a😀b", "a😁b")!;
    expect(apply("a😀b", change)).toBe("a😁b");
    expect(change.insert).toBe("😁");
    expect(change.delete).toBe(2);
  });

  it("turns the old text into the new text for any two texts", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), fc.string({ unit: "binary" }), (a, b) => {
        const change = changedMiddle(a, b);
        if (change === null) {
          expect(a).toBe(b);
        } else {
          expect(apply(a, change)).toBe(b);
        }
      }),
    );
  });
});
