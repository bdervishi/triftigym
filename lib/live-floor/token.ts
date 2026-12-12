import { timingSafeEqual } from "node:crypto";

/** Bearer token of the camera worker (LIVE_FLOOR_INGEST_TOKEN), compared in constant time. */
export function validIngestToken(request: Request) {
  const expected = process.env.LIVE_FLOOR_INGEST_TOKEN;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}
