import { timingSafeEqual } from "node:crypto";

/** True for "Authorization: Bearer <CRON_SECRET>" with a secret of at least 16 characters. */
export function cronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
