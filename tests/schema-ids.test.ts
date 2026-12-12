import { describe, expect, it } from "vitest";
import { checkinRequestSchema } from "@/lib/schemas/checkins";

// Postgres accepts any 8-4-4-4-12 hex id; hand-written ids from seeds or imports must keep working.
describe("ID validation", () => {
  it("accepts random and hand-written ids, rejects malformed ones", () => {
    const base = { qrToken: "x".repeat(32) };
    for (const id of ["a0bce1a3-8080-4d6a-a6d0-f45ff642a780", "11111111-1111-1111-1111-111111111111"]) {
      expect(checkinRequestSchema.safeParse({ ...base, idempotencyKey: id }).success).toBe(true);
    }
    for (const id of ["not-an-id", "11111111-1111-1111-1111-11111111111", "g1111111-1111-1111-1111-111111111111"]) {
      expect(checkinRequestSchema.safeParse({ ...base, idempotencyKey: id }).success).toBe(false);
    }
  });
});
