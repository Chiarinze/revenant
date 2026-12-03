import { describe, it, expect } from "vitest";
import { daysBetween, followUpsDue, type FollowUpVisit } from "./due";

const visit = (id: string, patientId: string, visitDate: string, followUpOn: string | null, errorBy: string | null = null): FollowUpVisit => ({
  id,
  patientId,
  visitDate,
  followUpOn,
  errorBy,
});
const P = [{ id: "p1" }, { id: "p2" }];
const TODAY = "2026-06-15";

describe("daysBetween", () => {
  it("counts days across months and leap years", () => {
    expect(daysBetween("2026-06-12", "2026-06-15")).toBe(3);
    expect(daysBetween("2026-02-28", "2026-03-01")).toBe(1);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-06-15", "2026-06-15")).toBe(0);
    expect(daysBetween("2025-12-31", "2026-01-01")).toBe(1);
  });
});

describe("followUpsDue", () => {
  it("lists a patient whose follow-up date is today, with 0 days overdue", () => {
    expect(followUpsDue(P, [visit("v1", "p1", "2026-06-01", TODAY)], TODAY)).toEqual([
      { patientId: "p1", followUpOn: TODAY, daysOverdue: 0 },
    ]);
  });
  it("does not list a follow-up in the future", () => {
    expect(followUpsDue(P, [visit("v1", "p1", "2026-06-01", "2026-06-16")], TODAY)).toEqual([]);
  });
  it("does not list a visit with no follow-up", () => {
    expect(followUpsDue(P, [visit("v1", "p1", "2026-06-01", null)], TODAY)).toEqual([]);
  });
  it("drops the patient when a newer visit has no follow-up", () => {
    const visits = [visit("v1", "p1", "2026-06-01", "2026-06-05"), visit("v2", "p1", "2026-06-10", null)];
    expect(followUpsDue(P, visits, TODAY)).toEqual([]);
  });
  it("uses a newer visit's follow-up even when it is today", () => {
    const visits = [visit("v1", "p1", "2026-06-01", "2026-06-05"), visit("v2", "p1", "2026-06-10", TODAY)];
    expect(followUpsDue(P, visits, TODAY)).toEqual([{ patientId: "p1", followUpOn: TODAY, daysOverdue: 0 }]);
  });
  it("skips a latest visit entered in error and uses the one before it", () => {
    const visits = [visit("v1", "p1", "2026-06-01", "2026-06-05"), visit("v2", "p1", "2026-06-10", null, "Ada")];
    expect(followUpsDue(P, visits, TODAY)).toEqual([{ patientId: "p1", followUpOn: "2026-06-05", daysOverdue: 10 }]);
  });
  it("lists nobody when every visit is entered in error", () => {
    expect(followUpsDue(P, [visit("v1", "p1", "2026-06-01", "2026-06-05", "Ada")], TODAY)).toEqual([]);
  });
  it("breaks same-date ties by visit ID, whatever the input order", () => {
    const a = visit("a", "p1", "2026-06-10", "2026-06-11");
    const b = visit("b", "p1", "2026-06-10", null);
    expect(followUpsDue(P, [a, b], TODAY)).toEqual([]);
    expect(followUpsDue(P, [b, a], TODAY)).toEqual([]);
    const c = visit("c", "p1", "2026-06-10", "2026-06-12");
    expect(followUpsDue(P, [c, b], TODAY)).toEqual([{ patientId: "p1", followUpOn: "2026-06-12", daysOverdue: 3 }]);
  });
  it("sorts by most overdue, then patient ID", () => {
    const patients = [{ id: "p3" }, { id: "p1" }, { id: "p2" }];
    const visits = [
      visit("v1", "p1", "2026-06-01", "2026-06-10"),
      visit("v2", "p2", "2026-06-01", "2026-06-10"),
      visit("v3", "p3", "2026-06-01", "2026-06-01"),
    ];
    expect(followUpsDue(patients, visits, TODAY).map((d) => d.patientId)).toEqual(["p3", "p1", "p2"]);
  });
  it("ignores visits of patients that are not in the list", () => {
    expect(followUpsDue([], [visit("v1", "p1", "2026-06-01", "2026-06-05")], TODAY)).toEqual([]);
  });
});
