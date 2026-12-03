import {
  referralStatus,
  type ArrivalFacts,
  type ReferralFacts,
  type ReferralStatus,
} from "./status";

export interface OrderableReferral extends ReferralFacts {
  urgency: "routine" | "urgent";
  referredOn: string;
}

const isWaiting = (status: ReferralStatus): boolean =>
  status === "open" || status === "acknowledged";

/**
 * Open and acknowledged referrals first, urgent before routine, then oldest
 * `referredOn`, then ID. IDs are compared with plain `<`, never `localeCompare`,
 * so every phone sorts the same way.
 */
export function orderReferrals<T extends OrderableReferral>(
  referrals: readonly T[],
  visits: readonly ArrivalFacts[],
): T[] {
  const decorated = referrals.map((r) => ({
    r,
    group: isWaiting(referralStatus(r, visits)) ? 0 : 1,
    urgent: r.urgency === "urgent" ? 0 : 1,
  }));
  decorated.sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group;
    if (a.urgent !== b.urgent) return a.urgent - b.urgent;
    if (a.r.referredOn !== b.r.referredOn) return a.r.referredOn < b.r.referredOn ? -1 : 1;
    return a.r.id < b.r.id ? -1 : a.r.id > b.r.id ? 1 : 0;
  });
  return decorated.map((d) => d.r);
}
