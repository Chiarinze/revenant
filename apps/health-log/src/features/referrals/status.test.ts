import { describe, it, expect } from "vitest";
import { referralStatus, statusRank } from "./status";

const r = (patch: Partial<{ acknowledgedBy: string | null; cancelledBy: string | null }> = {}) => ({
  id: "r1",
  acknowledgedBy: null,
  cancelledBy: null,
  ...patch,
});
const arrival = (errorBy: string | null = null) => ({ referralId: "r1", errorBy });

describe("referralStatus", () => {
  it("is open with no facts", () => {
    expect(referralStatus(r(), [])).toBe("open");
  });
  it("is acknowledged once acknowledged", () => {
    expect(referralStatus(r({ acknowledgedBy: "Ada" }), [])).toBe("acknowledged");
  });
  it("is cancelled once cancelled", () => {
    expect(referralStatus(r({ cancelledBy: "Ada" }), [])).toBe("cancelled");
  });
  it("shows cancelled over acknowledged", () => {
    expect(referralStatus(r({ acknowledgedBy: "A", cancelledBy: "B" }), [])).toBe("cancelled");
  });
  it("is arrived when a visit is linked", () => {
    expect(referralStatus(r(), [arrival()])).toBe("arrived");
  });
  it("shows a cancelled referral as arrived when a visit later arrives", () => {
    expect(referralStatus(r({ cancelledBy: "Ada" }), [arrival()])).toBe("arrived");
  });
  it("does not count an arrival visit marked in error", () => {
    expect(referralStatus(r({ acknowledgedBy: "Ada" }), [arrival("Bola")])).toBe("acknowledged");
  });
  it("ignores visits linked to other referrals", () => {
    expect(referralStatus(r(), [{ referralId: "other", errorBy: null }, { referralId: null, errorBy: null }])).toBe("open");
  });
});

describe("statusRank", () => {
  it("ranks open < acknowledged < cancelled < arrived", () => {
    expect(["open", "acknowledged", "cancelled", "arrived"].map((s) => statusRank(s as never))).toEqual([0, 1, 2, 3]);
  });
});
