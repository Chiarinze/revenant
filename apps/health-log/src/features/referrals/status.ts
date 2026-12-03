export type ReferralStatus = "open" | "acknowledged" | "cancelled" | "arrived";

export interface ReferralFacts {
  id: string;
  acknowledgedBy: string | null;
  cancelledBy: string | null;
}

export interface ArrivalFacts {
  referralId: string | null;
  errorBy: string | null;
}

/**
 * A referral's status is worked out from what was recorded, never stored:
 * arrived (a visit not entered in error is linked to it), else cancelled,
 * else acknowledged, else open. A cancelled referral that later arrives shows
 * as arrived. Because every input is a fact that is only ever added, the same
 * records give the same status on every phone, whatever order they synced in.
 */
export function referralStatus(
  referral: ReferralFacts,
  visits: readonly ArrivalFacts[],
): ReferralStatus {
  if (visits.some((v) => v.referralId === referral.id && v.errorBy === null)) return "arrived";
  if (referral.cancelledBy !== null) return "cancelled";
  if (referral.acknowledgedBy !== null) return "acknowledged";
  return "open";
}

const RANKS: Record<ReferralStatus, number> = {
  open: 0,
  acknowledged: 1,
  cancelled: 2,
  arrived: 3,
};

/** open 0, acknowledged 1, cancelled 2, arrived 3. Status only moves up. */
export function statusRank(status: ReferralStatus): number {
  return RANKS[status];
}
