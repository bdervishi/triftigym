import { z } from "zod";
export const gymOnboardingSchema = z.object({
  requestId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(200),
  city: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(2).max(12),
  description: z.string().trim().max(2000).default(""),
}).strict();
export const memberOnboardingSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
}).strict();
