import { describe, expect, it } from "vitest";
import { partnerApplicationSchema } from "@/lib/schemas/partners";
import { safeRedirectPath } from "@/lib/safe-redirect";
const valid = { gymName: "Test Studio", contactName: "Test Person", email: " Test@example.com ", city: "Zürich", phone: "+41 00 000 00 00", gymType: "gym", consent: true };
describe("partner application validation", () => {
  it("normalizes contact email and optional fields", () => expect(partnerApplicationSchema.parse(valid)).toMatchObject({ email: "test@example.com", message: "", website: "" }));
  it("requires explicit consent", () => expect(partnerApplicationSchema.safeParse({ ...valid, consent: false }).success).toBe(false));
  it("rejects invalid email", () => expect(partnerApplicationSchema.safeParse({ ...valid, email: "bad" }).success).toBe(false));
  it("rejects honeypot input", () => expect(partnerApplicationSchema.safeParse({ ...valid, website: "spam" }).success).toBe(false));
  it("bounds free text", () => expect(partnerApplicationSchema.safeParse({ ...valid, message: "x".repeat(2001) }).success).toBe(false));
});
describe("authentication redirect safety", () => {
  it.each(["//evil.example", "https://evil.example", "/\\evil.example", "/\n/evil.example", null])("rejects unsafe target %s", value => expect(safeRedirectPath(value)).toBe("/member"));
  it("preserves safe internal destinations", () => expect(safeRedirectPath("/gym/checkins?view=today")).toBe("/gym/checkins?view=today"));
});
