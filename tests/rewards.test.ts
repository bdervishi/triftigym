import { describe, expect, it } from "vitest";
import { decideReward, effectiveCost } from "@/lib/domain/rewards";

const plan = { priceCents: 15000, rewardPerVisitCents: 500, maxMonthlyRewardCents: 15000, maxRewardsPerDay: 1, minimumSessionMinutes: 45, currency: "CHF" };
const eligible = { membershipActive: true, gymActive: true, todayRewardCount: 0, monthRewardCents: 7000, completedSessionMinutes: 60, fraudBlocked: false };

describe("reward engine", () => {
  it("awards a configured reward for an eligible validated visit", () => expect(decideReward(plan, eligible)).toEqual({ eligible: true, amountCents: 500, reason: "eligible" }));
  it("never awards a second reward on the same day", () => expect(decideReward(plan, { ...eligible, todayRewardCount: 1 })).toMatchObject({ eligible: false, reason: "daily_limit" }));
  it("respects the monthly cap", () => expect(decideReward(plan, { ...eligible, monthRewardCents: 14900 })).toEqual({ eligible: true, amountCents: 100, reason: "eligible" }));
  it("holds back a too-short session", () => expect(decideReward(plan, { ...eligible, completedSessionMinutes: 32 })).toMatchObject({ eligible: false, reason: "session_too_short" }));
  it("calculates an effective cost without going below zero", () => { expect(effectiveCost(15000, 7000)).toBe(8000); expect(effectiveCost(15000, 16000)).toBe(0); });
});
