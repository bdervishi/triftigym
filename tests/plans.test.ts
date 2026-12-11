import { describe, expect, it } from "vitest";
import { planSchema } from "@/lib/schemas/plans";
const valid = { id: "842ad346-ed8f-4b67-9912-a0dbad327f8e", name: "Monthly", price: 150, rewardPerVisit: 5, maxReward: 150, minimumSessionMinutes: 45, currency: "CHF", active: true, expectedUpdatedAt: null };
describe("Plan configuration", () => {
  it("accepts the requested default configuration", () => { expect(planSchema.safeParse(valid).success).toBe(true); });
  it("rejects rewards exceeding price or budget", () => {
    expect(planSchema.safeParse({ ...valid, maxReward: 151 }).success).toBe(false);
    expect(planSchema.safeParse({ ...valid, rewardPerVisit: 151 }).success).toBe(false);
  });
  it("rejects invalid money precision and duration", () => {
    for (const price of [-1, Infinity, NaN, 150.001]) expect(planSchema.safeParse({ ...valid, price }).success).toBe(false);
    for (const minimumSessionMinutes of [0, -1, 1.5, 1441]) expect(planSchema.safeParse({ ...valid, minimumSessionMinutes }).success).toBe(false);
  });
  it("rejects unrecognized configuration and privilege fields", () => {
    expect(planSchema.safeParse({ ...valid, maxDailyReward: 10 }).success).toBe(false);
    expect(planSchema.safeParse({ ...valid, role: "platform_admin" }).success).toBe(false);
  });
});
