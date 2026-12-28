import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";
import { stripePriceFailure, stripePriceMismatch } from "@/lib/domain/billing";

const stripe = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), expire: vi.fn(), retrieve: vi.fn(), taxList: vi.fn(), taxCreate: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ checkout: { sessions: { create: stripe.create, expire: stripe.expire, list: (...args: unknown[]) => ({ autoPagingToArray: () => stripe.list(...args) }) } }, prices: { retrieve: stripe.retrieve }, taxRates: { list: stripe.taxList, create: stripe.taxCreate } }) }));
import { resetSwissVatRateCache } from "@/lib/camera/vat-stripe";
import { TERMS_VERSION } from "@/lib/legal";
import { POST as checkout } from "@/app/api/billing/checkout/route";
import { POST as link } from "@/app/api/admin/plans/stripe-link/route";

const planId = "a0bce1a3-8080-4d6a-a6d0-f45ff642a780";
const order = { planId, termsVersion: TERMS_VERSION, age: "adult" };
const monthly = { active: true, type: "recurring", currency: "chf", unit_amount: 15000, recurring: { interval: "month", interval_count: 1 } };
const post = (path: string, body: unknown, origin = "https://gymora.example") => new Request(`https://gymora.example${path}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });

beforeEach(() => {
  db.reset(); stripe.create.mockReset(); stripe.expire.mockReset(); stripe.list.mockReset().mockResolvedValue([]); stripe.retrieve.mockReset(); resetSwissVatRateCache();
  stripe.taxList.mockReset().mockResolvedValue({ data: [] }); stripe.taxCreate.mockReset().mockResolvedValue({ id: "txr_incl" });
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
});
afterEach(() => vi.unstubAllEnvs());

describe("Stripe price verification", () => {
  it("accepts an active monthly price with the plan's amount and currency", () => {
    expect(stripePriceMismatch(monthly, { price: "150.00", currency: "CHF" })).toBeNull();
  });
  it("rejects inactive, one-off, yearly, wrong-currency and wrong-amount prices", () => {
    expect(stripePriceMismatch({ ...monthly, active: false }, { price: 150, currency: "CHF" })).toMatch(/nicht aktiv/);
    expect(stripePriceMismatch({ ...monthly, type: "one_time", recurring: null }, { price: 150, currency: "CHF" })).toMatch(/wiederkehrend/);
    expect(stripePriceMismatch({ ...monthly, recurring: { interval: "year", interval_count: 1 } }, { price: 150, currency: "CHF" })).toMatch(/monatlich/);
    expect(stripePriceMismatch({ ...monthly, currency: "eur" }, { price: 150, currency: "CHF" })).toMatch(/Währung/);
    expect(stripePriceMismatch({ ...monthly, unit_amount: 14900 }, { price: 150, currency: "CHF" })).toMatch(/Betrag/);
  });
});

describe("Membership checkout", () => {
  beforeEach(() => { db.tables.launch_settings = { data: { sales_open: true }, error: null }; });
  it("sells nothing while the sale is paused, and says where to go", async () => {
    db.tables.memberships = { data: [], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
    for (const setting of [{ data: { sales_open: false }, error: null }, { data: null, error: null }, { data: null, error: { code: "PGRST205" } }]) {
      db.tables.launch_settings = setting;
      const response = await checkout(post("/api/billing/checkout", order));
      expect(response.status).toBe(409);
      expect((await response.json()).error).toMatch(/Warteliste/);
    }
    db.tables.launch_settings = { data: null, error: { code: "57014" } };
    expect((await checkout(post("/api/billing/checkout", order))).status).toBe(503);
    expect(stripe.create).not.toHaveBeenCalled();
  });
  it("refuses to start without the public app address or Stripe key", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect((await checkout(post("/api/billing/checkout", order))).status).toBe(503);
    expect(stripe.create).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests and anonymous users", async () => {
    expect((await checkout(post("/api/billing/checkout", order, "https://evil.example"))).status).toBe(403);
    db.user = null;
    expect((await checkout(post("/api/billing/checkout", order))).status).toBe(401);
  });
  it("needs the current terms and an age statement", async () => {
    db.tables.memberships = { data: [], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
    for (const body of [{ planId }, { ...order, age: undefined }, { ...order, age: "child" }, { ...order, termsVersion: "2020-01-01" }]) {
      expect((await checkout(post("/api/billing/checkout", body))).status).toBe(400);
    }
    expect(stripe.create).not.toHaveBeenCalled();
    stripe.create.mockResolvedValue({ url: "https://checkout.stripe.test/s/1" });
    expect((await checkout(post("/api/billing/checkout", { ...order, age: "guardian_consent" }))).status).toBe(200);
    expect(stripe.create.mock.calls[0][0].metadata).toMatchObject({ terms_version: TERMS_VERSION, age_statement: "guardian_consent" });
  });
  it("does not sell a second subscription to a member with a current membership", async () => {
    db.tables.memberships = { data: [{ status: "past_due", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" }], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
    expect((await checkout(post("/api/billing/checkout", order))).status).toBe(409);
    expect(stripe.create).not.toHaveBeenCalled();
  });
  it("does not offer plans without a Stripe price", async () => {
    db.tables.memberships = { data: [], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: null }, error: null };
    expect((await checkout(post("/api/billing/checkout", order))).status).toBe(409);
  });
  it("creates a subscription checkout carrying user and plan for the webhook", async () => {
    db.tables.memberships = { data: [], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
    stripe.create.mockResolvedValue({ url: "https://checkout.stripe.test/s/1" });
    const response = await checkout(post("/api/billing/checkout", order));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.test/s/1" });
    const session = stripe.create.mock.calls[0][0];
    expect(session).toMatchObject({ mode: "subscription", line_items: [{ price: "price_123456789", quantity: 1 }], success_url: "https://gymora.example/member?membership=success", subscription_data: { metadata: { plan_id: planId, user_id: "user-1", terms_version: TERMS_VERSION, age_statement: "adult" }, default_tax_rates: ["txr_incl"] } });
  });
  describe("two payment pages", () => {
    const page = (id: string, status: string, more = {}) => ({ id, status, client_reference_id: "user-1", metadata: { plan_id: planId }, subscription: null, ...more });
    beforeEach(() => {
      db.tables.memberships = { data: [{ status: "cancelled", stripe_customer_id: "cus_old", stripe_subscription_id: "sub_old" }], error: null };
      db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
      stripe.create.mockResolvedValue({ url: "https://checkout.stripe.test/s/2" });
    });
    it("closes the member's other open page, and nobody else's", async () => {
      stripe.list.mockResolvedValue([page("cs_mine", "open"), page("cs_other", "open", { client_reference_id: "user-2" }), page("cs_camera", "open", { metadata: { kind: "camera_package" } }), page("cs_expired", "expired"), page("cs_past", "complete", { subscription: "sub_old" })]);
      expect((await checkout(post("/api/billing/checkout", order))).status).toBe(200);
      expect(stripe.expire.mock.calls).toEqual([["cs_mine"]]);
      const inOneHour = Date.now() / 1000 + 3600;
      expect(Math.abs(stripe.create.mock.calls[0][0].expires_at - inOneHour)).toBeLessThan(5);
    });
    it("does not sell again while a payment is still being confirmed", async () => {
      stripe.list.mockResolvedValue([page("cs_paid", "complete", { subscription: "sub_new" })]);
      const response = await checkout(post("/api/billing/checkout", order));
      expect(response.status).toBe(409);
      expect((await response.json()).error).toMatch(/schon eingegangen/);
      expect(stripe.create).not.toHaveBeenCalled();
    });
    it("still sells when Stripe does not list the pages", async () => {
      stripe.list.mockRejectedValue(new Error("no permission"));
      expect((await checkout(post("/api/billing/checkout", order))).status).toBe(200);
    });
    it("keeps the Stripe customer of a returning member, unless Stripe no longer has it", async () => {
      await checkout(post("/api/billing/checkout", order));
      expect(stripe.create.mock.calls[0][0]).toMatchObject({ customer: "cus_old" });
      expect(stripe.create.mock.calls[0][0].customer_email).toBeUndefined();
      stripe.create.mockReset().mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "resource_missing", param: "customer" })).mockResolvedValue({ url: "https://checkout.stripe.test/s/3" });
      expect((await checkout(post("/api/billing/checkout", order))).status).toBe(200);
      expect(stripe.create.mock.calls[1][0]).toMatchObject({ customer_email: "member@example.test" });
      expect(stripe.create.mock.calls[1][0].customer).toBeUndefined();
    });
  });
  it("treats the plan price as including Swiss VAT, never the rate added on top for camera packages", async () => {
    vi.stubEnv("STRIPE_CAMERA_TAX_RATE_ID", "txr_exclusive");
    db.tables.memberships = { data: [], error: null };
    db.tables.membership_plans = { data: { stripe_price_id: "price_123456789" }, error: null };
    stripe.create.mockResolvedValue({ url: "https://checkout.stripe.test/s/1" });
    await checkout(post("/api/billing/checkout", order));
    expect(stripe.taxList).toHaveBeenCalledWith(expect.objectContaining({ inclusive: true }));
    expect(stripe.taxCreate).toHaveBeenCalledWith(expect.objectContaining({ inclusive: true, percentage: 8.1, country: "CH" }));
    vi.stubEnv("STRIPE_CAMERA_TAX_MODE", "none");
    await checkout(post("/api/billing/checkout", order));
    expect(stripe.create.mock.calls[0][0].subscription_data.default_tax_rates).toEqual(["txr_incl"]);
    expect(stripe.create.mock.calls[1][0].subscription_data.default_tax_rates).toBeUndefined();
  });
});

describe("Linking plans to Stripe prices", () => {
  const body = { planId, stripePriceId: "price_123456789" };
  it("is limited to platform admins", async () => {
    for (const role of ["member", "gym_owner", "gym_manager"]) {
      db.role = role;
      expect((await link(post("/api/admin/plans/stripe-link", body))).status).toBe(403);
    }
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects prices that do not match the plan", async () => {
    db.role = "platform_admin";
    db.tables.membership_plans = { data: { price: 150, currency: "CHF", stripe_price_id: null }, error: null };
    stripe.retrieve.mockResolvedValue({ ...monthly, unit_amount: 9900 });
    const response = await link(post("/api/admin/plans/stripe-link", body));
    expect(response.status).toBe(422);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects unknown prices and malformed ids", async () => {
    db.role = "platform_admin";
    db.tables.membership_plans = { data: { price: 150, currency: "CHF", stripe_price_id: null }, error: null };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stripe.retrieve.mockRejectedValue(Object.assign(new Error("No such price"), { code: "resource_missing", statusCode: 404 }));
    const unknown = await link(post("/api/admin/plans/stripe-link", body));
    expect(unknown.status).toBe(422);
    expect((await unknown.json()).error).toMatch(/anderen Konto oder zum Testmodus/);
    expect((await link(post("/api/admin/plans/stripe-link", { planId, stripePriceId: "prod_123456789" }))).status).toBe(400);
  });
  it("tells the admin what is wrong with the key, without Stripe's own text", () => {
    expect(stripePriceFailure({ code: "secret_key_required", statusCode: 401 })).toMatch(/pk_…/);
    expect(stripePriceFailure({ statusCode: 401, message: "Invalid API Key provided: sk_live_abc" })).toMatch(/lehnt den Schlüssel/);
    expect(stripePriceFailure({ statusCode: 401, message: "Invalid API Key provided: sk_live_abc" })).not.toContain("sk_live");
    expect(stripePriceFailure({ statusCode: 403 })).toMatch(/Berechtigung/);
    expect(stripePriceFailure(new Error("network"))).toMatch(/nicht erreichbar/);
  });
  it("links a verified price through the audited database function", async () => {
    db.role = "platform_admin";
    db.tables.membership_plans = { data: { price: 150, currency: "CHF", stripe_price_id: null }, error: null };
    stripe.retrieve.mockResolvedValue(monthly);
    expect((await link(post("/api/admin/plans/stripe-link", body))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("admin_link_stripe_price", { p_plan_id: planId, p_price_id: "price_123456789" });
  });
});
