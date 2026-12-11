export type RewardPlan = {
  priceCents: number;
  rewardPerVisitCents: number;
  maxMonthlyRewardCents: number;
  maxRewardsPerDay: number;
  minimumSessionMinutes: number;
  currency: string;
};

export type CheckinEligibility = {
  membershipActive: boolean;
  gymActive: boolean;
  todayRewardCount: number;
  monthRewardCents: number;
  completedSessionMinutes?: number;
  fraudBlocked: boolean;
};

export type RewardDecision =
  | { eligible: true; amountCents: number; reason: "eligible" }
  | {
      eligible: false;
      amountCents: 0;
      reason:
        | "membership_inactive"
        | "gym_inactive"
        | "daily_limit"
        | "monthly_cap"
        | "session_too_short"
        | "fraud_review";
    };

/** Pure server-domain calculation. Persistence and idempotency belong to the DB transaction/RPC. */
export function decideReward(plan: RewardPlan, eligibility: CheckinEligibility): RewardDecision {
  if (!eligibility.membershipActive) return { eligible: false, amountCents: 0, reason: "membership_inactive" };
  if (!eligibility.gymActive) return { eligible: false, amountCents: 0, reason: "gym_inactive" };
  if (eligibility.fraudBlocked) return { eligible: false, amountCents: 0, reason: "fraud_review" };
  if (eligibility.todayRewardCount >= plan.maxRewardsPerDay) return { eligible: false, amountCents: 0, reason: "daily_limit" };
  if (
    eligibility.completedSessionMinutes !== undefined &&
    eligibility.completedSessionMinutes < plan.minimumSessionMinutes
  ) return { eligible: false, amountCents: 0, reason: "session_too_short" };

  const remaining = plan.maxMonthlyRewardCents - eligibility.monthRewardCents;
  if (remaining <= 0) return { eligible: false, amountCents: 0, reason: "monthly_cap" };
  return { eligible: true, amountCents: Math.min(plan.rewardPerVisitCents, remaining), reason: "eligible" };
}

export function effectiveCost(priceCents: number, earnedCents: number) {
  return Math.max(0, priceCents - earnedCents);
}
