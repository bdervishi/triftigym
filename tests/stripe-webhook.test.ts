import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ rpc }) }));
import { POST } from "@/app/api/stripe/webhook/route";

const secret = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");
const event = { id: "evt_1", object: "event", type: "customer.subscription.updated", created: 1769904100, data: { object: { id: "sub_1", status: "active" } } };

function signed(payload: string, sigSecret = secret) {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: sigSecret });
  return new Request("https://gymora.example/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": header }, body: payload });
}

beforeEach(() => {
  rpc.mockReset();
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
});
afterEach(() => vi.unstubAllEnvs());

describe("Stripe webhook", () => {
  it("passes the event creation time so older events cannot overwrite newer state", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const response = await POST(signed(JSON.stringify(event)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, duplicate: false });
    expect(rpc).toHaveBeenCalledWith("apply_stripe_event", expect.objectContaining({ p_event_id: "evt_1", p_type: event.type, p_object: event.data.object, p_created: 1769904100 }));
  });

  it("reports duplicates without failing", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const response = await POST(signed(JSON.stringify(event)));
    expect(await response.json()).toEqual({ received: true, duplicate: true });
  });

  it("rejects a wrong signature before touching the database", async () => {
    const response = await POST(signed(JSON.stringify(event), "whsec_other"));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 500 so Stripe retries when the database fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await POST(signed(JSON.stringify(event)));
    expect(response.status).toBe(500);
  });
});
