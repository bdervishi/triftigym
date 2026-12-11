import { z } from "zod";
export const partnerOnboardingSchema = z.object({
  gymName:z.string().trim().min(2).max(120),
  contactName:z.string().trim().min(2).max(120),
  companyName:z.string().trim().min(2).max(160),
  address:z.string().trim().min(3).max(200),
  city:z.string().trim().min(2).max(120),
  postalCode:z.string().trim().min(2).max(12),
  phone:z.string().trim().min(6).max(40),
  gymType:z.enum(["gym","studio","functional","other"]),
  consent:z.literal(true),
}).strict();
