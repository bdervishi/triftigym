import { z } from "zod";

export const checkinRequestSchema = z.object({
  // Long QR token or the 8-character short code (with optional hyphen or spaces).
  qrToken: z.string().trim().min(8).max(512),
  locationId: z.guid().optional(),
  idempotencyKey: z.guid(),
  deviceLatitude: z.number().gte(-90).lte(90).optional(),
  deviceLongitude: z.number().gte(-180).lte(180).optional(),
});

export const checkoutRequestSchema = z.object({
  checkinId: z.guid(),
  // Current QR code of the check-in location: proof that the member is still in the gym.
  qrToken: z.string().trim().min(8).max(512),
});
