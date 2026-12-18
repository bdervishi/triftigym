import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";
import { checkoutRequestSchema } from "@/lib/schemas/checkins";
import { checkoutResultMessage } from "@/lib/domain/checkin-messages";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
import { POST as complete } from "@/app/api/checkins/complete/route";
import { POST as checkin } from "@/app/api/checkins/route";

const checkinId = "4f7f2a8e-2f4b-4a5e-9d6c-3c2b1a0f9e8d";
const code = "n".repeat(43);
const post = (path: string, body: unknown, origin = "https://gymora.example") => new Request(`https://gymora.example${path}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });
beforeEach(() => { db.reset(); vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("Checkout requires the gym's current QR code", () => {
  it("rejects a checkout without code before reaching the database", async () => {
    expect(checkoutRequestSchema.safeParse({ checkinId }).success).toBe(false);
    const response = await complete(post("/api/checkins/complete", { checkinId }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/QR-Code/);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("passes the code to the database check", async () => {
    db.rpc.mockResolvedValue({ data: { checkin_id: checkinId, reward_status: "available", amount: 5, currency: "CHF" }, error: null });
    expect((await complete(post("/api/checkins/complete", { checkinId, qrToken: code }))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("complete_checkin", { p_checkin_id: checkinId, p_qr_token: code });
  });
  it("reports a wrong short code returned by the database", async () => {
    db.rpc.mockResolvedValue({ data: { error: "qr_not_valid" }, error: null });
    const response = await complete(post("/api/checkins/complete", { checkinId, qrToken: "K7P4-QX9M" }));
    expect(response.status).toBe(422);
    expect((await response.json()).reason).toBe("qr_not_valid");
  });
  it("explains a code from another location and an ended session", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "qr_wrong_location" } });
    expect((await (await complete(post("/api/checkins/complete", { checkinId, qrToken: code }))).json()).error).toMatch(/anderen Standorts/);
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "checkin_not_open" } });
    expect((await (await complete(post("/api/checkins/complete", { checkinId, qrToken: code }))).json()).error).toMatch(/bereits beendet oder abgelaufen/);
  });
  it("rejects cross-origin and anonymous checkouts", async () => {
    expect((await complete(post("/api/checkins/complete", { checkinId, qrToken: code }, "https://evil.example"))).status).toBe(403);
    db.user = null;
    expect((await complete(post("/api/checkins/complete", { checkinId, qrToken: code }))).status).toBe(401);
  });
});

describe("Check-in while a session is running", () => {
  it("tells the member to end the running session first", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "checkin_already_open" } });
    const json = await (await checkin(post("/api/checkins", { qrToken: code, idempotencyKey: checkinId }))).json();
    expect(json.error).toMatch(/bereits eingecheckt/);
    expect(json.reason).toBe("checkin_already_open");
  });
});

describe("Checkout feedback", () => {
  it("names the paid amount, the missing minutes and expired sessions", () => {
    expect(checkoutResultMessage({ reward_status: "available", amount: "5.00", currency: "CHF" })).toBe("Training beendet. CHF 5.00 sind in deinem Wallet freigegeben.");
    expect(checkoutResultMessage({ reward_status: "cancelled", reason: "session_too_short", duration_minutes: 10, minimum_minutes: 45 })).toMatch(/nach 10 Minuten.*mindestens 45 Minuten/);
    expect(checkoutResultMessage({ reward_status: "cancelled", reason: "session_expired" })).toMatch(/älter als 5 Stunden/);
    expect(checkoutResultMessage({ reward_status: "held" })).toMatch(/geprüft/);
    expect(checkoutResultMessage({ reward_status: "not_eligible" })).toMatch(/keinen weiteren Reward/);
    expect(checkoutResultMessage({ idempotent: true })).toMatch(/bereits beendet/);
  });
});
