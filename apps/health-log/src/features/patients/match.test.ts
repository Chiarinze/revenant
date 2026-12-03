import { describe, it, expect } from "vitest";
import { findPossibleDuplicates, patientMatchKey, searchPatients } from "./match";

const p = (id: string, fullName: string, village: string) => ({ id, fullName, village });

describe("patientMatchKey", () => {
  it("ignores case, spacing and accents", () => {
    expect(patientMatchKey("Musa  Ibrahim", "Ìbàdàn")).toBe(patientMatchKey("musa ibrahim", "ibadan"));
  });
  it("keeps name and village apart", () => {
    expect(patientMatchKey("ab", "c")).not.toBe(patientMatchKey("a", "bc"));
  });
});

describe("findPossibleDuplicates", () => {
  it("flags both patients of a pair", () => {
    const d = findPossibleDuplicates([p("1", "Musa Ibrahim", "Kano"), p("2", " musa  IBRAHIM", "kano"), p("3", "Ada", "Kano")]);
    expect([...d].sort()).toEqual(["1", "2"]);
  });
  it("does not flag the same name in another village", () => {
    expect(findPossibleDuplicates([p("1", "Musa", "Kano"), p("2", "Musa", "Jos")]).size).toBe(0);
  });
  it("flags all three of a three-way duplicate", () => {
    const d = findPossibleDuplicates([p("1", "Ada", "X"), p("2", "ADA", "x"), p("3", "áda", "X")]);
    expect([...d].sort()).toEqual(["1", "2", "3"]);
  });
  it("returns nothing for no patients", () => {
    expect(findPossibleDuplicates([]).size).toBe(0);
  });
});

describe("searchPatients", () => {
  const all = [p("1", "Amina Bello", "Ikorodu"), p("2", "Ngozi Éze", "Enugu"), p("3", "Musa", "Kano")];
  it("matches name case-insensitively", () => {
    expect(searchPatients(all, "AMINA").map((x) => x.id)).toEqual(["1"]);
  });
  it("matches village", () => {
    expect(searchPatients(all, "kano").map((x) => x.id)).toEqual(["3"]);
  });
  it("ignores spaces and accents", () => {
    expect(searchPatients(all, "n g o z i e z e").map((x) => x.id)).toEqual(["2"]);
    expect(searchPatients(all, "Éze").map((x) => x.id)).toEqual(["2"]);
  });
  it("returns everyone for an empty query", () => {
    expect(searchPatients(all, "")).toHaveLength(3);
    expect(searchPatients(all, "   ")).toHaveLength(3);
  });
  it("returns nothing when nothing matches", () => {
    expect(searchPatients(all, "zzz")).toEqual([]);
  });
});
