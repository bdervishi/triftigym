import { z } from "zod";

export const checkinRequestSchema = z.object({
  qrToken: z.string().min(16).max(512),
  locationId: z.string().uuid().optional(),
  idempotencyKey: z.string().uuid(),
  deviceLatitude: z.number().gte(-90).lte(90).optional(),
  deviceLongitude: z.number().gte(-180).lte(180).optional(),
});

export const checkoutRequestSchema = z.object({
  checkinId: z.string().uuid(),
  // Current QR code of the check-in location: proof that the member is still in the gym.
  qrToken: z.string().min(16).max(512),
});
