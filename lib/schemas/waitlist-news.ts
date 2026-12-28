import { z } from "zod";

const text = { subject: z.string().trim().min(3).max(120).regex(/^[^\r\n]*$/), body: z.string().trim().min(20).max(5000) };
export const waitlistNewsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("test"), ...text }).strict(),
  z.object({ action: z.literal("release"), id: z.guid(), ...text }).strict(),
  z.object({ action: z.literal("stop"), id: z.guid() }).strict(),
]);

export type WaitlistNews = {
  confirmed: number; nextAllowed: string | null;
  draft: { id: string; subject: string; body: string; testedAt: string | null } | null;
  sent: { id: string; subject: string; body: string; releasedAt: string; stoppedAt: string | null; recipients: number; open: number; failed: number }[];
};
