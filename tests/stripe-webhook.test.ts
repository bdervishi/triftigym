import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ rpc }) }));
const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), retrieve: vi.fn() }));
vi.mock("@/lib/stripe", async () => {
  const { default: StripeSdk } = await import("stripe");
  return { getStripe: () => ({ webhooks: new StripeSdk("sk_test_dummy").webhooks, invoiceItems: { create: api.create, list: api.list }, invoices: { retrieve: api.retrieve } }) };
});
import { POST } from "@/app/api/stripe/webhook/route";
import { nextDeduction } from "@/lib/portal/wallet";

const secret = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");
const event = { id: "evt_1", object: "event", type: "customer.subscription.updated", created: 1769904100, data: { object: { id: "sub_1", status: "active" } } };

function signed(payload: string, sigSecret = secret) {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: sigSecret });
  return new Request("https://gymora.example/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": header }, body: payload });
}

beforeEach(() => {
  rpc.mockReset();
  for (const fn of Object.values(api)) fn.mockReset();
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

describe("Reward balance on the renewal invoice", () => {
  const draft = { id: "in_1", object: "invoice", status: "draft", billing_reason: "subscription_cycle", customer: "cus_1", currency: "chf", total: 10000, amount_due: 10000, parent: { subscription_details: { subscription: "sub_1", metadata: {} } } };
  const send = (type: string, object: object) => POST(signed(JSON.stringify({ id: "evt_i", object: "event", type, created: 1769904100, data: { object } })));
  const reserved = (extra = {}) => ({ id: "credit-1", status: "reserved", amount_cents: 3500, currency: "CHF", existing: false, ...extra });
  const answers = (reserve: { data?: unknown; error?: unknown }) => rpc.mockImplementation(async (fn: string) => fn === "reserve_invoice_credit" ? { data: null, error: null, ...reserve } : { data: true, error: null });
  const called = () => rpc.mock.calls.map(call => call[0]);

  it("adds the reserved amount as a negative line and confirms it", async () => {
    answers({ data: reserved() }); api.create.mockResolvedValue({ id: "ii_1" });
    expect((await send("invoice.created", draft)).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("reserve_invoice_credit", { p_invoice_id: "in_1", p_subscription_id: "sub_1", p_amount_cents: 10000, p_currency: "chf" });
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_1", invoice: "in_1", amount: -3500, currency: "chf" }), { idempotencyKey: "reward-credit-credit-1" });
    expect(rpc).toHaveBeenCalledWith("confirm_invoice_credit", { p_invoice_id: "in_1", p_item_id: "ii_1" });
    expect(called()).toEqual(["reserve_invoice_credit", "confirm_invoice_credit", "apply_stripe_event"]);
  });

  it("leaves first invoices, finished invoices and camera invoices alone", async () => {
    answers({ data: reserved() });
    await send("invoice.created", { ...draft, billing_reason: "subscription_create" });
    await send("invoice.created", { ...draft, status: "open" });
    await send("invoice.created", { ...draft, parent: { subscription_details: { subscription: "sub_1", metadata: { kind: "camera_package" } } } });
    expect(called()).toEqual(["apply_stripe_event", "apply_stripe_event", "apply_camera_billing_event"]);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("puts the subscription's VAT on the deduction as well, and none when there is none", async () => {
    answers({ data: reserved() }); api.create.mockResolvedValue({ id: "ii_1" });
    await send("invoice.created", { ...draft, default_tax_rates: [{ id: "txr_incl" }] });
    await send("invoice.created", draft);
    expect(api.create.mock.calls.at(-2)?.[0].tax_rates).toEqual(["txr_incl"]);
    expect(api.create.mock.calls.at(-1)?.[0]).not.toHaveProperty("tax_rates");
  });

  it("does not add the line twice when an earlier delivery already did", async () => {
    answers({ data: reserved({ existing: true }) }); api.list.mockResolvedValue({ data: [{ id: "ii_9", metadata: { reward_credit_id: "credit-1" } }] });
    await send("invoice.created", draft);
    expect(api.create).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("confirm_invoice_credit", { p_invoice_id: "in_1", p_item_id: "ii_9" });
  });

  it("answers 500 on a temporary Stripe failure and keeps the reservation", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    answers({ data: reserved() }); api.create.mockRejectedValue(new Error("network")); api.retrieve.mockResolvedValue({ status: "draft" });
    expect((await send("invoice.created", draft)).status).toBe(500);
    expect(called()).toEqual(["reserve_invoice_credit"]);
  });

  it("returns the balance when the invoice can no longer be changed", async () => {
    answers({ data: reserved() }); api.create.mockRejectedValue(new Error("not editable")); api.retrieve.mockResolvedValue({ status: "open" }); api.list.mockResolvedValue({ data: [] });
    expect((await send("invoice.created", draft)).status).toBe(200);
    expect(called()).toEqual(["reserve_invoice_credit", "return_invoice_credit", "apply_stripe_event"]);
  });

  it("returns the balance for a voided invoice", async () => {
    answers({});
    await send("invoice.voided", { ...draft, status: "void" });
    expect(rpc).toHaveBeenCalledWith("return_invoice_credit", { p_invoice_id: "in_1", p_reason: "invoice.voided" });
  });

  it("never holds an invoice back while migration 0029 is missing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    answers({ error: { code: "PGRST202" } });
    expect((await send("invoice.created", draft)).status).toBe(200);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("announces at most the plan price and carries the rest over", () => {
    const wallet = { balances: [{ currency: "CHF", amount: 130.5 }], deductions: [], membership: { renews_at: "2027-01-06T00:00:00Z", ends_at: null, price: 100, currency: "CHF" } };
    expect(nextDeduction(wallet)).toMatchObject({ amount: 100, rest: 30.5 });
    expect(nextDeduction({ ...wallet, membership: { ...wallet.membership, renews_at: null, ends_at: "2027-01-06T00:00:00Z" } })).toBeNull();
  });
});
