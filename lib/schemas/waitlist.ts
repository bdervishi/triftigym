import { z } from "zod";

export const joinWaitlistSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  postalCode: z.string().trim().regex(/^[1-9]\d{3}$/),
  wish: z.string().trim().max(120).default(""),
  source: z.string().max(40).default("direkt"),
  consent: z.literal(true),
  /** Hidden field: people leave it empty, simple bots fill it in. */
  website: z.string().max(200).default(""),
}).strict();
export const waitlistTokenSchema = z.object({ token: z.guid() }).strict();
