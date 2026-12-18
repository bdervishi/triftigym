import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  updateSubscription: vi.fn(),
  disconnect: vi.fn(),
  stravaConfig: vi.fn(),
}));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({ rpc: mocks.rpc, auth: { admin: { deleteUser: mocks.deleteUser } } }),
}));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ subscriptions: { update: mocks.updateSubscription } }) }));
vi.mock("@/lib/strava/config", () => ({ stravaConfig: mocks.stravaConfig }));
vi.mock("@/lib/strava/sync", () => ({ disconnectStrava: mocks.disconnect }));
import { DELETE, GET } from "@/app/api/account/route";

const status = (over: Record<string, unknown> = {}) => ({
  role: "member", deleted: false, open_training: false, balances: [],
  membership: { stripe_subscription_id: "sub_123", status: "active", current_period_end: "2027-01-10T00:00:00+00:00" },
  ...over,
});
const del = (body: unknown, origin = "https://gymora.example") =>
  new Request("https://gymora.example/api/account", { method: "DELETE", headers: { origin }, body: JSON.stringify(body) });
const rpcCalls = (name: string) => mocks.rpc.mock.calls.filter(call => call[0] === name);

function answer(state: ReturnType<typeof status>, deleted: unknown = { deleted: true, already: false, forfeited: [] }) {
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "account_deletion_status") return { data: state, error: null };
    if (name === "account_delete_member") return { data: deleted, error: null };
    return { data: null, error: { message: "unexpected" } };
  });
}

beforeEach(() => {
  db.reset();
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.deleteUser.mockResolvedValue({ data: {}, error: null });
  mocks.updateSubscription.mockResolvedValue({ id: "sub_123", cancel_at: 1799539200 });
  mocks.stravaConfig.mockReturnValue(null);
  mocks.disconnect.mockResolvedValue(true);
  answer(status());
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/account", () => {
  it("needs a signed-in member", async () => {
    db.user = null;
    expect((await GET()).status).toBe(401);
  });

  it("reports the feature as unavailable before migration 0025", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
    expect(await (await GET()).json()).toEqual({ available: false });
  });

  it("shows balance, training and subscription end without the Stripe id", async () => {
    answer(status({ open_training: true, balances: [{ currency: "CHF", amount: "15.00" }] }));
    const body = await (await GET()).json();
    expect(body).toEqual({
      available: true, can_delete: true, open_training: true,
      balances: [{ currency: "CHF", amount: 15 }],
      membership: { status: "active", current_period_end: "2027-01-10T00:00:00+00:00" },
    });
    expect(JSON.stringify(body)).not.toContain("sub_123");
  });

  it("marks studio owners as not deletable here", async () => {
    answer(status({ role: "gym_owner" }));
    expect((await (await GET()).json()).can_delete).toBe(false);
  });
});

describe("DELETE /api/account", () => {
  it("refuses other origins and a missing or wrong confirmation", async () => {
    expect((await DELETE(del({ confirm: "LÖSCHEN" }, "https://evil.example"))).status).toBe(403);
    expect((await DELETE(del({}))).status).toBe(400);
    expect((await DELETE(del({ confirm: "ja" }))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("needs a signed-in member", async () => {
    db.user = null;
    expect((await DELETE(del({ confirm: "LÖSCHEN" }))).status).toBe(401);
  });

  it("does not let an open balance lapse without explicit confirmation", async () => {
    answer(status({ balances: [{ currency: "CHF", amount: 15 }] }));
    const response = await DELETE(del({ confirm: "LÖSCHEN" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "forfeit_required" });
    expect(mocks.updateSubscription).not.toHaveBeenCalled();
    expect(rpcCalls("account_delete_member")).toHaveLength(0);
  });

  it("leaves studio owners to an administrator", async () => {
    answer(status({ role: "gym_owner" }));
    expect((await DELETE(del({ confirm: "LÖSCHEN" }))).status).toBe(403);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("ends the subscription at period end, disconnects Strava, deletes the data and the login", async () => {
    answer(status({ balances: [{ currency: "CHF", amount: 15 }] }), { deleted: true, already: false, forfeited: [{ currency: "CHF", amount: "15.00" }] });
    mocks.stravaConfig.mockReturnValue({ clientId: "1" });
    const response = await DELETE(del({ confirm: " löschen ", forfeit: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, forfeited: [{ currency: "CHF", amount: 15 }], membership_ends_at: new Date(1799539200 * 1000).toISOString() });
    expect(mocks.updateSubscription).toHaveBeenCalledWith("sub_123", { cancel_at_period_end: true });
    expect(mocks.disconnect).toHaveBeenCalledWith("user-1", expect.objectContaining({ config: { clientId: "1" } }));
    expect(rpcCalls("account_delete_member")[0][1]).toEqual({ p_user: "user-1", p_confirm_forfeit: true });
    expect(mocks.deleteUser).toHaveBeenCalledWith("user-1", true);
    // Order: Stripe before the data, the login last.
    expect(mocks.updateSubscription.mock.invocationCallOrder[0]).toBeLessThan(mocks.rpc.mock.invocationCallOrder[1]);
    expect(mocks.rpc.mock.invocationCallOrder[1]).toBeLessThan(mocks.deleteUser.mock.invocationCallOrder[0]);
  });

  it("deletes nothing when Stripe cannot stop the renewal", async () => {
    mocks.updateSubscription.mockRejectedValue(Object.assign(new Error("down"), { code: "api_connection_error" }));
    const response = await DELETE(del({ confirm: "LÖSCHEN" }));
    expect(response.status).toBe(502);
    expect(rpcCalls("account_delete_member")).toHaveLength(0);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("goes on when the subscription no longer exists at Stripe", async () => {
    mocks.updateSubscription.mockRejectedValue(Object.assign(new Error("gone"), { code: "resource_missing" }));
    const response = await DELETE(del({ confirm: "LÖSCHEN" }));
    expect(response.status).toBe(200);
    expect((await response.json()).membership_ends_at).toBeNull();
    expect(mocks.deleteUser).toHaveBeenCalled();
  });

  it("works without a subscription and without Strava", async () => {
    answer(status({ membership: null }));
    expect((await DELETE(del({ confirm: "LÖSCHEN" }))).status).toBe(200);
    expect(mocks.updateSubscription).not.toHaveBeenCalled();
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });

  it("reports a login that could not be removed so the member can try again", async () => {
    mocks.deleteUser.mockResolvedValue({ data: null, error: { message: "boom" } });
    const response = await DELETE(del({ confirm: "LÖSCHEN" }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "login_not_removed" });
  });

  it("on a retry after deleted data skips Stripe and removes the login", async () => {
    answer(status({ deleted: true }), { deleted: true, already: true, forfeited: [] });
    expect((await DELETE(del({ confirm: "LÖSCHEN" }))).status).toBe(200);
    expect(mocks.updateSubscription).not.toHaveBeenCalled();
    expect(mocks.deleteUser).toHaveBeenCalledWith("user-1", true);
  });

  it("maps a lapse the database refuses to the same answer", async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === "account_deletion_status"
      ? { data: status({ membership: null }), error: null }
      : { data: null, error: { code: "P0001", message: "forfeit_not_confirmed" } });
    expect(await (await DELETE(del({ confirm: "LÖSCHEN" }))).json()).toEqual({ error: "forfeit_required" });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
});
