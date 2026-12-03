import { describe, it, expect } from "vitest";
import { orderReferrals } from "./order";

const r = (
  id: string,
  urgency: "routine" | "urgent",
  referredOn: string,
  extra: { acknowledgedBy?: string | null; cancelledBy?: string | null } = {},
) => ({ id, urgency, referredOn, acknowledgedBy: null, cancelledBy: null, ...extra });

const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("orderReferrals", () => {
  it("puts urgent before routine", () => {
    expect(ids(orderReferrals([r("a", "routine", "2026-01-01"), r("b", "urgent", "2026-02-01")], []))).toEqual(["b", "a"]);
  });
  it("puts oldest first within the same urgency", () => {
    expect(ids(orderReferrals([r("a", "routine", "2026-03-01"), r("b", "routine", "2026-01-01")], []))).toEqual(["b", "a"]);
  });
  it("breaks ties by ID with plain comparison", () => {
    expect(ids(orderReferrals([r("b", "routine", "2026-01-01"), r("B", "routine", "2026-01-01"), r("a", "routine", "2026-01-01")], []))).toEqual(["B", "a", "b"]);
  });
  it("lists open and acknowledged before cancelled and arrived", () => {
    const list = [
      r("cancelled", "urgent", "2026-01-01", { cancelledBy: "x" }),
      r("arrived", "urgent", "2026-01-01"),
      r("acked", "routine", "2026-05-01", { acknowledgedBy: "x" }),
      r("open", "routine", "2026-06-01"),
    ];
    const visits = [{ referralId: "arrived", errorBy: null }];
    expect(ids(orderReferrals(list, visits))).toEqual(["acked", "open", "arrived", "cancelled"]);
  });
  it("does not depend on input order and does not change its input", () => {
    const list = [r("a", "routine", "2026-01-01"), r("b", "urgent", "2026-01-02"), r("c", "routine", "2026-01-01")];
    const copy = [...list];
    expect(ids(orderReferrals(list, []))).toEqual(ids(orderReferrals([...list].reverse(), [])));
    expect(list).toEqual(copy);
  });
});
