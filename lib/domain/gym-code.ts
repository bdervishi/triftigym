import { randomInt } from "node:crypto";

// Short check-in code shown next to the gym QR code (server only). 32 characters without 0, 1, I and O, 8 places;
// must match normalise_gym_code in supabase/migrations/0026_review_access.sql.
export const SHORT_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateShortCode() {
  let code = "";
  for (let i = 0; i < 8; i++) code += SHORT_CODE_ALPHABET[randomInt(SHORT_CODE_ALPHABET.length)];
  return code;
}

/** "K7P4QX9M" → "K7P4-QX9M" for display. */
export const formatShortCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
