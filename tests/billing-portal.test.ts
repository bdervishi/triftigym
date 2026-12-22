import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

const stripe = vi.hoisted(() => ({ portal: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ billingPortal: { sessions: { create: stripe.portal } } }) }));
import { POST as portal } from "@/app/api/billing/portal/route";
import { GET as plans } from "@/app/api/billing/plans/route";

const post = (origin = "https://gymora.example", body?: unknown) => new Request("https://gymora.example/api/billing/portal", { method: "POST", headers: { origin }, ...(body ? { body: JSON.stringify(body) } : {}) });

beforeEach(() => {
  db.reset(); stripe.portal.mockReset().mockResolvedValue({ url: "https://billing.stripe.com/p/session/test" });
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
});
afterEach(() => vi.unstubAllEnvs());

describe("Member billing portal", () => {
  it("opens the portal for the member's own Stripe customer and returns to the subscription on the profile page", async () => {
    db.tables.memberships = { data: { stripe_customer_id: "cus_member_1" }, error: null };
    const response = await portal(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "https://billing.stripe.com/p/session/test" });
    expect(stripe.portal).toHaveBeenCalledWith({ customer: "cus_member_1", return_url: "https://gymora.example/member/profile#abo", locale: "de" });
    // Looked up by the signed-in user, never by a customer id from the request.
    expect(db.calls).toContainEqual({ table: "memberships", method: "eq", args: ["user_id", "user-1"] });
  });

  it("opens the cancellation directly and lets Stripe return to Gymora afterwards", async () => {
    db.tables.memberships = { data: { stripe_customer_id: "cus_member_1", stripe_subscription_id: "sub_member_1" }, error: null };
    // A subscription named in the request is ignored: only the member's own one can be cancelled.
    expect((await portal(post(undefined, { action: "cancel", subscription: "sub_other" }))).status).toBe(200);
    expect(stripe.portal).toHaveBeenCalledTimes(1);
    expect(stripe.portal.mock.calls[0][0]).toMatchObject({
      customer: "cus_member_1", return_url: "https://gymora.example/member/profile#abo",
      flow_data: { type: "subscription_cancel", subscription_cancel: { subscription: "sub_member_1" }, after_completion: { type: "redirect", redirect: { return_url: "https://gymora.example/member/profile?membership=ending" } } },
    });
  });

  it("falls back to the general portal when Stripe refuses the cancellation flow", async () => {
    db.tables.memberships = { data: { stripe_customer_id: "cus_member_1", stripe_subscription_id: "sub_member_1" }, error: null };
    stripe.portal.mockRejectedValueOnce(new Error("already set to cancel"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await portal(post(undefined, { action: "cancel" }))).status).toBe(200);
    expect(stripe.portal.mock.calls[1][0]).not.toHaveProperty("flow_data");
  });

  it("refuses foreign origins, missing logins and missing configuration", async () => {
    expect((await portal(post("https://evil.example"))).status).toBe(403);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect((await portal(post())).status).toBe(503);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    db.user = null;
    expect((await portal(post())).status).toBe(401);
    expect(stripe.portal).not.toHaveBeenCalled();
  });

  it("explains when there is no Stripe subscription to manage", async () => {
    db.tables.memberships = { data: null, error: null };
    const response = await portal(post());
    expect(response.status).toBe(404);
    expect((await response.json()).error).toMatch(/kein Abo bei Stripe/);
  });

  it("answers 503 when Stripe refuses the session, e.g. without a saved portal configuration", async () => {
    db.tables.memberships = { data: { stripe_customer_id: "cus_member_1" }, error: null };
    stripe.portal.mockRejectedValue(new Error("No configuration provided"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await portal(post());
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/nicht erreichbar/);
  });
});

describe("Membership overview", () => {
  it("shows a planned end and whether the portal applies, without exposing the customer id", async () => {
    db.tables.membership_plans = { data: [], error: null };
    db.tables.memberships = { data: { status: "active", current_period_end: "2027-01-31T00:00:00Z", cancel_at: "2027-01-31T00:00:00Z", stripe_customer_id: "cus_member_1", membership_plans: { name: "Basic" } }, error: null };
    const body = await (await plans()).json();
    expect(body.membership).toEqual({ status: "active", currentPeriodEnd: "2027-01-31T00:00:00Z", planName: "Basic", cancelAt: "2027-01-31T00:00:00Z", manageable: true });
    expect(JSON.stringify(body)).not.toContain("cus_member_1");
  });

  it("marks a membership without Stripe (review account) as not manageable", async () => {
    db.tables.membership_plans = { data: [], error: null };
    db.tables.memberships = { data: { status: "active", current_period_end: null, stripe_customer_id: null, membership_plans: null }, error: null };
    expect((await (await plans()).json()).membership).toMatchObject({ manageable: false, cancelAt: null });
  });
});
