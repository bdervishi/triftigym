/** The example plan shown on the public pages: price per month and credit per valid training day. */
export const EXAMPLE_PLAN = { price: 150, reward: 5 };
export const MAX_VISITS = 30;

export type TrainingCost = {
  monthly: number; perVisit: number;
  gymoraMonthly: number; gymoraPerVisit: number;
  /** From how many trainings a month Gymora costs less than today; null when that never happens. */
  cheaperFrom: number | null;
};

/** What one training really costs with today's membership and with the example plan. null for unusable input. */
export function trainingCost(price: number, period: "month" | "year", visits: number): TrainingCost | null {
  if (!Number.isFinite(price) || price <= 0 || price > 10_000 || !Number.isInteger(visits) || visits < 1 || visits > MAX_VISITS) return null;
  const monthly = period === "year" ? price / 12 : price;
  const net = (count: number) => Math.max(0, EXAMPLE_PLAN.price - count * EXAMPLE_PLAN.reward);
  const cheaperFrom = Array.from({ length: MAX_VISITS }, (_, index) => index + 1).find(count => net(count) < monthly) ?? null;
  return { monthly, perVisit: monthly / visits, gymoraMonthly: net(visits), gymoraPerVisit: net(visits) / visits, cheaperFrom };
}
