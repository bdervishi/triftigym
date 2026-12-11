import { z } from "zod";
export const partnerApplicationSchema = z.object({
  gymName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  city: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(40),
  gymType: z.enum(["gym", "studio", "functional", "other"]),
  message: z.string().trim().max(2000).default(""),
  consent: z.literal(true),
  website: z.string().max(0).default(""),
});
