import { EXAMPLE_PLAN } from "@/lib/domain/training-cost";

/** The sample month on the home page: 30 days, starting on a Monday. */
export const MONTH_DAYS = 30;
/** Usual training days by trainings per week, counted from Monday = 0. */
export const RHYTHMS: Record<number, number[]> = { 1: [2], 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 5] };

export function rhythmDays(perWeek: number) {
  return Array.from({ length: MONTH_DAYS }, (_, index) => index + 1).filter(day => RHYTHMS[perWeek]?.includes((day - 1) % 7));
}

/** Next month's bill in the example plan. The credit never exceeds the price. */
export function nextBill(trainings: number) {
  const credit = Math.min(EXAMPLE_PLAN.price, Math.max(0, trainings) * EXAMPLE_PLAN.reward);
  return { credit, bill: EXAMPLE_PLAN.price - credit };
}
