import { z } from "zod";
const money = z.number().finite().min(0).max(100000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001, "Maximal zwei Nachkommastellen.");
export const planSchema = z.object({
  id: z.string().uuid(), name: z.string().trim().min(2).max(120),
  price: money, rewardPerVisit: money, maxReward: money,
  minimumSessionMinutes: z.number().int().min(1).max(1440),
  currency: z.enum(["CHF", "EUR", "USD"]), active: z.boolean(),
  expectedUpdatedAt: z.string().datetime({ offset: true }).nullable(),
}).strict().refine(value => value.maxReward <= value.price && value.rewardPerVisit <= value.maxReward, { message: "Reward pro Besuch ≤ Monatslimit ≤ Mitgliedschaftspreis." });
