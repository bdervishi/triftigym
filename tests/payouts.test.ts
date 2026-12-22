import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { db, mockClient } from "./helpers/supabase-mock";
import { sumMonthMoney } from "@/lib/payouts";

const list = vi.fn();
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => mockClient() }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ balanceTransactions: { list } }) }));
const { GET, POST } = await import("@/app/api/admin/payouts/route");

const invoice = (extra = {}) => ({ subscription: "sub_1", total: 15000, tax: 1124, subscription_details: { metadata: { plan_id: "p" } }, ...extra });
const charge = (inv: unknown = invoice()) => ({ object: "charge", invoice: inv });
const entry = (amount: number, fee: number, source: unknown, currency = "chf") => ({ amount, fee, currency, source }) as unknown as Stripe.BalanceTransaction;
const post = (body: unknown, origin = "https://gymora.example") => POST(new Request("https://gymora.example/api/admin/payouts", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const next = { month: "2027-01-01", from: 1798758000, to: 1801436400, complete: true };

beforeEach(() => {
  db.reset(); db.role = "platform_admin";
  list.mockReset().mockImplementation(async function* () { yield entry(15000, 465, charge()); });
  db.rpc.mockImplementation(async (...args: unknown[]) => ({ data: args[0] === "payout_overview" ? { settings: { pool_percent: 60, visit_amount: 5 }, runs: [], next } : args[0] === "payout_calculation" ? { month: next.month, total: 20 } : null, error: null }));
});

describe("income of a month", () => {
  it("adds up payments with their VAT and fees", () => {
    expect(sumMonthMoney([entry(15000, 465, charge()), entry(11500, 364, charge(invoice({ total: 11500, tax: 862 })))]))
      .toEqual({ payments: 2, collected: 26500, refunded: 0, vat: 1986, fees: 829 });
  });
  it("takes back refunds and disputes with their share of the VAT", () => {
    expect(sumMonthMoney([entry(15000, 465, charge()), entry(-7500, 0, { object: "refund", charge: charge() }), entry(-15000, 2000, { object: "dispute", charge: charge() })]))
      .toEqual({ payments: 1, collected: 15000, refunded: 22500, vat: -562, fees: 2465 });
  });
  it("leaves out camera packages, payments without subscription and payouts to the bank", () => {
    expect(sumMonthMoney([
      entry(20000, 600, charge(invoice({ subscription_details: { metadata: { kind: "camera_package" } } }))), entry(5000, 100, charge(null)),
      entry(5000, 100, charge(invoice({ subscription: null }))), entry(-9000, 0, { object: "payout" }), entry(-50, 0, null),
    ])).toEqual({ payments: 0, collected: 0, refunded: 0, vat: 0, fees: 0 });
  });
  it("refuses other currencies instead of mixing them", () => {
    expect(() => sumMonthMoney([entry(15000, 465, charge(), "eur")])).toThrow("payout_currency_unsupported");
  });
});

describe("admin settlement", () => {
  it("shows a preview from Stripe for exactly that month", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ preview: { total: 20, complete: true }, previewError: "" });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ created: { gte: next.from, lt: next.to } }));
    expect(db.rpc).toHaveBeenCalledWith("payout_calculation", { p_month: next.month, p_money: { payments: 1, collected: 15000, refunded: 0, vat: 1124, fees: 465 } });
  });
  it("keeps the closed months visible when Stripe does not answer, without a preview", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    list.mockImplementation(() => { throw new Error("down"); });
    const body = await (await GET()).json();
    expect(body.preview).toBeNull();
    expect(body.previewError).toMatch(/Stripe/);
    expect((await post({ action: "close", month: next.month, expectedTotal: 20 })).status).toBe(503);
    expect(db.rpc).not.toHaveBeenCalledWith("close_payout_month", expect.anything());
  });
  it("closes with freshly read figures and the total the admin saw", async () => {
    expect((await post({ action: "close", month: next.month, expectedTotal: 20 })).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("close_payout_month", { p_admin: "user-1", p_month: next.month, p_money: { payments: 1, collected: 15000, refunded: 0, vat: 1124, fees: 465 }, p_expected_total: 20 });
    expect((await post({ action: "close", month: "2027-02-01", expectedTotal: 20 })).status).toBe(409);
  });
  it("explains a refusal of the database", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "already_paid" } });
    const refused = await post({ action: "reopen", month: next.month });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toMatch(/überwiesen/);
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
    expect((await (await GET()).json()).error).toMatch(/0035/);
  });
  it("is for admins only and checks the input", async () => {
    expect((await post({ action: "settings", poolPercent: 60, visitAmount: 5.05 })).status).toBe(200);
    expect(db.rpc).toHaveBeenLastCalledWith("set_payout_settings", { p_admin: "user-1", p_pool_percent: 60, p_visit_amount: 5.05 });
    expect((await post({ action: "settings", poolPercent: 120, visitAmount: 5 })).status).toBe(400);
    expect((await post({ action: "close", month: "2027-01-15", expectedTotal: 1 })).status).toBe(400);
    expect((await post({ action: "reopen", month: next.month }, "https://evil.example")).status).toBe(403);
    db.rpc.mockClear(); db.role = "gym_owner";
    expect((await post({ action: "reopen", month: next.month })).status).toBe(403);
    expect((await GET()).status).toBe(403);
    db.user = null;
    expect((await GET()).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
