import { describe, it, expect } from "vitest";
import { groupVisitsByPatient, orderTimeline } from "./order";

const v = (id: string, patientId: string, visitDate: string) => ({ id, patientId, visitDate });
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("orderTimeline", () => {
  it("puts the newest date first", () => {
    expect(ids(orderTimeline([v("a", "p", "2026-01-01"), v("b", "p", "2026-03-01"), v("c", "p", "2026-02-01")]))).toEqual(["b", "c", "a"]);
  });
  it("orders the same date by ID ascending with plain comparison", () => {
    expect(ids(orderTimeline([v("b", "p", "2026-01-01"), v("B", "p", "2026-01-01"), v("a", "p", "2026-01-01")]))).toEqual(["B", "a", "b"]);
  });
  it("gives the same result for any input order", () => {
    const list = [v("a", "p", "2026-01-01"), v("b", "p", "2026-01-01"), v("c", "p", "2026-02-01")];
    expect(ids(orderTimeline([...list].reverse()))).toEqual(ids(orderTimeline(list)));
  });
  it("does not change its input", () => {
    const list = [v("a", "p", "2026-01-01"), v("b", "p", "2026-02-01")];
    orderTimeline(list);
    expect(ids(list)).toEqual(["a", "b"]);
  });
});

describe("groupVisitsByPatient", () => {
  it("groups by patient, each group in timeline order", () => {
    const groups = groupVisitsByPatient([v("a", "p1", "2026-01-01"), v("b", "p2", "2026-01-01"), v("c", "p1", "2026-02-01")]);
    expect(ids(groups.get("p1") ?? [])).toEqual(["c", "a"]);
    expect(ids(groups.get("p2") ?? [])).toEqual(["b"]);
    expect(groups.get("p3")).toBeUndefined();
  });
});
