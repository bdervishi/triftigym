import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { db, mockClient } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", async () => ({ createAdminSupabaseClient: () => (mockClient)() }));
const { checkoutCreate, taxList, taxCreate } = vi.hoisted(() => ({ checkoutCreate: vi.fn(), taxList: vi.fn(), taxCreate: vi.fn() }));
vi.mock("@/lib/stripe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/stripe")>("@/lib/stripe");
  return { getStripe: () => ({ ...actual.getStripe(), checkout: { sessions: { create: checkoutCreate } }, taxRates: { list: taxList, create: taxCreate } }) };
});

import { GET, POST } from "@/app/api/camera-orders/route";
import { GET as PHOTOS_GET, POST as PHOTOS_POST } from "@/app/api/camera-orders/photos/route";
import { POST as CHECKOUT } from "@/app/api/camera-orders/checkout/route";
import { GET as CRON } from "@/app/api/cron/camera-health/route";
import { POST as WEBHOOK } from "@/app/api/stripe/webhook/route";
import { isCameraPackageEvent } from "@/lib/camera/billing";
import { cameraTaxMode, cameraVatPercent, monthlyFee, withVat } from "@/lib/camera/vat";
import { resetSwissVatRateCache } from "@/lib/camera/vat-stripe";
import { billingPossible, checksPassed, demoCameraData, demoPhotos } from "@/lib/camera/orders";

const order = "c1111111-1111-4111-8111-111111111111";
const installer = "d1111111-1111-4111-8111-111111111111";
const origin = "https://gymora.example";
const post = (body: unknown, url = "/api/camera-orders", from = origin) => new Request(`${origin}${url}`, { method: "POST", headers: { origin: from }, body: JSON.stringify(body) });
const rpcByName = (answers: Record<string, { data: unknown; error: unknown }>) => db.rpc.mockImplementation(async (...args: unknown[]) => answers[args[0] as string] ?? { data: null, error: null });
const check = { camera: "Kraft", stream_stable: true, zones_visible: true, no_taboo_zones: true, worker_online: true, display_ok: true };

beforeEach(() => {
  db.reset();
  checkoutCreate.mockReset();
  taxList.mockReset().mockResolvedValue({ data: [] });
  taxCreate.mockReset().mockResolvedValue({ id: "txr_new" });
  resetSwissVatRateCache();
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("camera orders, phase 2 data", () => {
  it("adds installers, protocol, alerts and photo counts and hides prices from installers", async () => {
    db.tables.camera_orders = { data: [
      { id: order, gym_id: "gym-own", status: "installed", quote_setup: 3990, quote_monthly: 149, quote_note: "x", billing_status: "none", gyms: { name: "Eigenes Studio", city: "Bern" } },
      { id: "c2", gym_id: "gym-job", status: "site_visit", quote_setup: 7490, quote_monthly: 279, quote_note: "geheim", billing_status: "active", gyms: null },
    ], error: null };
    db.tables.gym_staff = { data: [{ gym_id: "gym-own", role: "gym_owner" }], error: null };
    db.tables.gyms = { data: [{ id: "gym-own", name: "Eigenes Studio", city: "Bern", owner_id: null }], error: null };
    db.tables.camera_order_photos = { data: [{ order_id: order }, { order_id: order }], error: null };
    db.tables.camera_alerts = { data: [{ id: "a1", gym_id: "gym-own", camera_id: "k1", started_at: "2026-01-01T08:00:00Z", resolved_at: null, email_sent: true, gym_cameras: { name: "Kraft" }, gyms: [{ name: "Eigenes Studio" }] }], error: null };
    rpcByName({ is_installer: { data: true, error: null }, camera_order_sites: { data: [{ order_id: "c2", gym_name: "Fremdes Studio", address: "Weg 1", postal_code: "8000", city: "Zürich" }], error: null } });
    const body = await (await GET()).json();
    expect(body.phase2).toBe(true);
    expect(body.installer).toBe(true);
    expect(body.photo_counts).toEqual({ [order]: 2 });
    expect(body.alerts[0]).toMatchObject({ camera_name: "Kraft", gym_name: "Eigenes Studio" });
    const own = body.orders.find((item: { id: string }) => item.id === order);
    const job = body.orders.find((item: { id: string }) => item.id === "c2");
    expect(own.quote_monthly).toBe(149);
    expect(job).toMatchObject({ gym: { name: "Fremdes Studio", city: "Zürich" }, site: { address: "Weg 1", postal_code: "8000", city: "Zürich" } });
    expect(job).not.toHaveProperty("quote_monthly");
    expect(job).not.toHaveProperty("billing_status");
    expect(body.installers).toEqual([]);
  });

  it("serves phase 1 data while migration 0021 is missing", async () => {
    let call = 0;
    db.tables.camera_orders = { data: null, error: { code: "42703", message: "column camera_orders.installer_id does not exist" } };
    const original = db.tables.camera_orders;
    // First select (with phase 2 columns) fails, the fallback succeeds.
    Object.defineProperty(db.tables, "camera_orders", { get: () => (call++ === 0 ? original : { data: [{ id: order, gym_id: "g", status: "requested", gyms: null }], error: null }), configurable: true });
    const body = await (await GET()).json();
    expect(body.available).toBe(true);
    expect(body.phase2).toBe(false);
    expect(body.orders).toHaveLength(1);
    expect(body).not.toHaveProperty("installers");
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("camera orders, phase 2 actions", () => {
  it("lets installers report progress and maps refusals", async () => {
    expect((await POST(post({ action: "installer_report", order_id: order, step: "go_live" }))).status).toBe(400);
    db.rpc.mockResolvedValueOnce({ data: "installed", error: null });
    const done = await POST(post({ action: "installer_report", order_id: order, step: "installation_done", message: "4 Kameras" }));
    expect(await done.json()).toEqual({ status: "installed" });
    expect(db.rpc).toHaveBeenLastCalledWith("installer_report", { p_order_id: order, p_step: "installation_done", p_message: "4 Kameras" });
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55000", message: "invalid_status" } });
    expect((await POST(post({ action: "installer_report", order_id: order, step: "installation_done" }))).status).toBe(409);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42883", message: "function installer_report does not exist" } });
    const missing = await POST(post({ action: "installer_report", order_id: order, step: "site_visit_done" }));
    expect([missing.status, (await missing.json()).error]).toEqual([503, "phase2_not_installed"]);
  });

  it("validates the protocol and purges photos after the owner signed", async () => {
    expect((await POST(post({ action: "acceptance_prepare", order_id: order, checks: [] }))).status).toBe(400);
    expect((await POST(post({ action: "acceptance_prepare", order_id: order, checks: [{ ...check, stream_stable: "ja" }] }))).status).toBe(400);
    db.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await POST(post({ action: "acceptance_prepare", order_id: order, checks: [check], notes: "ok" }))).status).toBe(200);
    expect(db.rpc).toHaveBeenLastCalledWith("prepare_camera_acceptance", { p_order_id: order, p_checks: [check], p_notes: "ok" });

    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55000", message: "checks_open" } });
    const open = await POST(post({ action: "acceptance_sign", order_id: order, signed_name: "Olga Owner" }));
    expect([open.status, (await open.json()).error]).toEqual([409, "checks_open"]);
    expect(db.storage.remove).not.toHaveBeenCalled();

    db.rpc.mockResolvedValueOnce({ data: "live", error: null });
    db.storage.list.mockResolvedValueOnce({ data: [{ name: "a.jpg" }, { name: "b.jpg" }], error: null });
    const signed = await POST(post({ action: "acceptance_sign", order_id: order, signed_name: "Olga Owner" }));
    expect(await signed.json()).toEqual({ status: "live" });
    expect(db.storage.list).toHaveBeenCalledWith("camera-order-photos", order, { limit: 100 });
    expect(db.storage.remove).toHaveBeenCalledWith("camera-order-photos", [`${order}/a.jpg`, `${order}/b.jpg`]);
  });

  it("purges photos when an order is cancelled or goes live, not on other updates", async () => {
    db.tables.camera_orders = { data: [{ id: order }], error: null };
    await POST(post({ action: "admin_update", order_id: order, status: "site_visit" }));
    expect(db.storage.list).not.toHaveBeenCalled();
    await POST(post({ action: "admin_update", order_id: order, status: "cancelled" }));
    expect(db.storage.list).toHaveBeenCalledTimes(1);
    db.rpc.mockResolvedValueOnce({ data: "cancelled", error: null });
    await POST(post({ action: "respond", order_id: order, decision: "withdraw" }));
    expect(db.storage.list).toHaveBeenCalledTimes(2);
  });

  it("links installer accounts by e-mail, admins only", async () => {
    const link = { action: "installer_link", installer_id: installer, email: "Tech@Firma.ch" };
    expect((await POST(post(link))).status).toBe(403);
    db.tables.profiles = { data: { role: "platform_admin" }, error: null };
    const unknown = await POST(post(link));
    expect([unknown.status, (await unknown.json()).error]).toEqual([404, "account_not_found"]);
    db.tables.profiles = { data: { role: "platform_admin", id: "u-9" }, error: null };
    db.tables.installer_members = { data: [{ id: "m1" }], error: null };
    const linked = await POST(post(link));
    expect([linked.status, (await linked.json()).user_id]).toEqual([201, "u-9"]);
    expect(db.calls).toContainEqual({ table: "profiles", method: "ilike", args: ["email", "tech@firma.ch"] });
    expect(db.calls).toContainEqual({ table: "installer_members", method: "insert", args: [{ installer_id: installer, user_id: "u-9" }] });
    db.tables.installer_members = { data: null, error: { code: "23505", message: "duplicate" } };
    expect((await POST(post(link))).status).toBe(409);
  });

  it("assigns an installer and copies its name onto the order", async () => {
    db.tables.installers = { data: { name: "Montage Partner AG" }, error: null };
    db.tables.camera_orders = { data: [{ id: order }], error: null };
    expect((await POST(post({ action: "admin_assign", order_id: order, installer_id: installer }))).status).toBe(200);
    expect(db.calls).toContainEqual({ table: "camera_orders", method: "update", args: [{ installer_id: installer, installer_name: "Montage Partner AG" }] });
    db.tables.camera_orders = { data: [], error: null };
    expect((await POST(post({ action: "installer_create", name: "X" }))).status).toBe(400);
    db.tables.installers = { data: [], error: null };
    expect((await POST(post({ action: "installer_create", name: "Neue Montage GmbH", contact_email: "a@b.ch" }))).status).toBe(403);
  });
});

describe("site photos", () => {
  const photos = (query = `?order_id=${order}`) => PHOTOS_GET(new Request(`${origin}/api/camera-orders/photos${query}`));

  it("lists photos with signed links", async () => {
    expect((await photos("?order_id=x")).status).toBe(400);
    db.tables.camera_order_photos = { data: [{ id: "p1", path: `${order}/a.jpg`, created_at: "2026-01-01" }], error: null };
    rpcByName({ can_edit_camera_photos: { data: true, error: null } });
    db.storage.createSignedUrls.mockResolvedValueOnce({ data: [{ path: `${order}/a.jpg`, signedUrl: "https://storage.example/a.jpg?token=1" }], error: null });
    const body = await (await photos()).json();
    expect(body).toMatchObject({ editable: true, max: 10, photos: [{ id: "p1", url: "https://storage.example/a.jpg?token=1" }] });
    expect(db.storage.createSignedUrls).toHaveBeenCalledWith("camera-order-photos", [`${order}/a.jpg`], 900);
  });

  it("hands out upload URLs only while photos are editable and below the limit", async () => {
    const ask = () => PHOTOS_POST(post({ action: "upload_url", order_id: order, content_type: "image/jpeg" }, "/api/camera-orders/photos"));
    expect((await PHOTOS_POST(post({ action: "upload_url", order_id: order, content_type: "image/gif" }, "/api/camera-orders/photos"))).status).toBe(400);
    expect((await PHOTOS_POST(post({ action: "upload_url", order_id: order, content_type: "image/jpeg" }, "/api/camera-orders/photos", "https://evil.example"))).status).toBe(403);
    rpcByName({ can_edit_camera_photos: { data: false, error: null } });
    expect((await (await ask()).json()).error).toBe("photos_locked");
    rpcByName({ can_edit_camera_photos: { data: true, error: null } });
    db.tables.camera_order_photos = { data: Array.from({ length: 10 }, (_, index) => ({ id: `p${index}` })), error: null };
    expect((await (await ask()).json()).error).toBe("photo_limit");
    db.tables.camera_order_photos = { data: [], error: null };
    db.storage.createSignedUploadUrl.mockImplementationOnce(async (_bucket, path) => ({ data: { path, token: "tok", signedUrl: "https://x" }, error: null }));
    const body = await (await ask()).json();
    expect(body.path).toMatch(new RegExp(`^${order}/[0-9a-f-]{36}\\.jpg$`));
    expect(body).toMatchObject({ token: "tok", bucket: "camera-order-photos" });
  });

  it("registers uploads and removes refused files, never registered ones", async () => {
    const path = `${order}/e1111111-1111-4111-8111-111111111111.jpg`;
    const register = (p = path) => PHOTOS_POST(post({ action: "register", order_id: order, path: p }, "/api/camera-orders/photos"));
    expect((await register("b2222222-2222-4222-8222-222222222222/e1111111-1111-4111-8111-111111111111.jpg")).status).toBe(400);
    expect((await register(`${order}/../x.jpg`)).status).toBe(400);
    db.rpc.mockResolvedValueOnce({ data: "p1", error: null });
    expect((await register()).status).toBe(201);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "54000", message: "photo_limit" } });
    db.tables.camera_order_photos = { data: [], error: null };
    expect((await register()).status).toBe(409);
    expect(db.storage.remove).toHaveBeenCalledWith("camera-order-photos", [path]);
    db.storage.remove.mockClear();
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0002", message: "not_found" } });
    expect((await register()).status).toBe(404);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "54000", message: "photo_limit" } });
    db.tables.camera_order_photos = { data: [{ id: "p1" }], error: null };
    await register();
    expect(db.storage.remove).not.toHaveBeenCalled();
  });

  it("deletes the stored file after the database allowed it", async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55000", message: "photos_locked" } });
    expect((await PHOTOS_POST(post({ action: "delete", photo_id: order }, "/api/camera-orders/photos"))).status).toBe(409);
    expect(db.storage.remove).not.toHaveBeenCalled();
    db.rpc.mockResolvedValueOnce({ data: `${order}/a.jpg`, error: null });
    expect((await PHOTOS_POST(post({ action: "delete", photo_id: order }, "/api/camera-orders/photos"))).status).toBe(200);
    expect(db.storage.remove).toHaveBeenCalledWith("camera-order-photos", [`${order}/a.jpg`]);
  });
});

describe("camera package checkout", () => {
  const start = () => CHECKOUT(post({ order_id: order }, "/api/camera-orders/checkout"));
  it("needs Stripe and the app URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    const response = await start();
    expect([response.status, (await response.json()).error]).toEqual([503, "billing_not_configured"]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("refuses managers and starts a subscription with the quoted monthly price", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/");
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "owner_required" } });
    expect((await start()).status).toBe(403);
    db.rpc.mockResolvedValueOnce({ data: { order_id: order, gym_id: "g1", gym_name: "Atlas", package_name: "Standard", quote_monthly: 149.5, quote_currency: "CHF", stripe_customer_id: null }, error: null });
    checkoutCreate.mockResolvedValueOnce({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    const response = await start();
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    expect(db.rpc).toHaveBeenLastCalledWith("camera_billing_checkout", { p_order_id: order });
    const session = checkoutCreate.mock.calls[0][0];
    expect(session).toMatchObject({
      mode: "subscription", client_reference_id: order, customer_email: "member@example.test",
      success_url: "https://gymora.example/gym/kameras?billing=success", cancel_url: "https://gymora.example/gym/kameras?billing=cancelled",
      metadata: { kind: "camera_package", order_id: order }, subscription_data: { metadata: { kind: "camera_package", order_id: order } },
    });
    expect(session.line_items[0].price_data).toEqual({ currency: "chf", unit_amount: 14950, recurring: { interval: "month" }, product_data: { name: "Gymora Kamera-Paket Standard", description: "Atlas" } });
    expect(session.line_items[0].tax_rates).toEqual(["txr_new"]);
    expect(session).toMatchObject({ billing_address_collection: "required" });
    expect(session.customer_update).toBeUndefined();
  });

  const accepted = (customer: string | null = null) => db.rpc.mockResolvedValueOnce({ data: { order_id: order, gym_id: "g1", gym_name: "Atlas", package_name: "Standard", quote_monthly: 149, quote_currency: "CHF", stripe_customer_id: customer }, error: null });

  it("adds the open setup fee once to the first invoice, with VAT and a note for the webhook", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    checkoutCreate.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    db.rpc.mockResolvedValueOnce({ data: { order_id: order, gym_id: "g1", gym_name: "Atlas", package_name: "Standard", quote_monthly: 149, quote_setup: 1200.5, quote_currency: "CHF", stripe_customer_id: null }, error: null });
    expect((await start()).status).toBe(200);
    const session = checkoutCreate.mock.calls[0][0];
    expect(session.line_items).toHaveLength(2);
    expect(session.line_items[1]).toEqual({ quantity: 1, price_data: { currency: "chf", unit_amount: 120050, product_data: { name: "Einrichtung Kamera-Paket Standard (einmalig)", description: "Atlas" } }, tax_rates: session.line_items[0].tax_rates });
    expect(session.metadata.setup_amount).toBe("1200.50");
    expect(session.subscription_data.metadata.setup_amount).toBe("1200.50");
    accepted();
    expect((await start()).status).toBe(200);
    expect(checkoutCreate.mock.calls[1][0].line_items).toHaveLength(1);
    expect(checkoutCreate.mock.calls[1][0].metadata.setup_amount).toBeUndefined();
  });

  it("adds Swiss VAT 8.1 % as an exclusive tax rate, created once and then reused", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    checkoutCreate.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    accepted();
    expect((await start()).status).toBe(200);
    expect(taxCreate).toHaveBeenCalledWith(expect.objectContaining({ percentage: 8.1, inclusive: false, country: "CH", jurisdiction: "CH", tax_type: "vat", display_name: "MWST", metadata: { gymora: "ch_vat_standard" } }));
    accepted("cus_1");
    expect((await start()).status).toBe(200);
    expect(taxList).toHaveBeenCalledTimes(1);
    expect(taxCreate).toHaveBeenCalledTimes(1);
    const second = checkoutCreate.mock.calls[1][0];
    expect(second).toMatchObject({ customer: "cus_1", customer_update: { address: "auto" }, line_items: [{ tax_rates: ["txr_new"] }] });
    expect(second.automatic_tax).toBeUndefined();
  });

  it("reuses an existing Gymora VAT rate or the configured one", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    checkoutCreate.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    taxList.mockResolvedValueOnce({ data: [
      { id: "txr_other", percentage: 8.1, country: "CH", metadata: {} },
      { id: "txr_old", percentage: 7.7, country: "CH", metadata: { gymora: "ch_vat_standard" } },
      { id: "txr_found", percentage: 8.1, country: "CH", metadata: { gymora: "ch_vat_standard" } },
    ] });
    accepted();
    await start();
    expect(checkoutCreate.mock.calls[0][0].line_items[0].tax_rates).toEqual(["txr_found"]);
    expect(taxCreate).not.toHaveBeenCalled();

    resetSwissVatRateCache();
    vi.stubEnv("STRIPE_CAMERA_TAX_RATE_ID", "txr_configured");
    accepted();
    await start();
    expect(checkoutCreate.mock.calls[1][0].line_items[0].tax_rates).toEqual(["txr_configured"]);
    expect(taxList).toHaveBeenCalledTimes(1);
  });

  it("uses Stripe Tax in automatic mode and no tax in mode none", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    checkoutCreate.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    vi.stubEnv("STRIPE_CAMERA_TAX_MODE", "automatic");
    accepted("cus_1");
    await start();
    const automatic = checkoutCreate.mock.calls[0][0];
    expect(automatic).toMatchObject({ automatic_tax: { enabled: true }, customer_update: { address: "auto" }, billing_address_collection: "required" });
    expect(automatic.line_items[0].price_data.tax_behavior).toBe("exclusive");
    expect(automatic.line_items[0].tax_rates).toBeUndefined();

    vi.stubEnv("STRIPE_CAMERA_TAX_MODE", "none");
    accepted();
    await start();
    const none = checkoutCreate.mock.calls[1][0];
    expect(none.automatic_tax).toBeUndefined();
    expect(none.line_items[0].tax_rates).toBeUndefined();
    expect(none.line_items[0].price_data.tax_behavior).toBeUndefined();
    expect(taxList).not.toHaveBeenCalled();
  });

  it("answers 502 when the tax rate cannot be set up", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    taxList.mockRejectedValueOnce(new Error("stripe down"));
    accepted();
    const response = await start();
    expect([response.status, (await response.json()).error]).toEqual([502, "checkout_failed"]);
    expect(checkoutCreate).not.toHaveBeenCalled();
  });
});

describe("Swiss VAT helpers", () => {
  it("reads the tax mode and shows net and gross monthly amounts", () => {
    expect([cameraTaxMode(undefined), cameraTaxMode(" Automatic "), cameraTaxMode("none"), cameraTaxMode("weird")]).toEqual(["rate", "automatic", "none", "rate"]);
    expect([cameraVatPercent("rate"), cameraVatPercent("automatic"), cameraVatPercent("none")]).toEqual([8.1, 8.1, null]);
    expect([withVat(149, 8.1), withVat(79, 8.1), withVat(279, 8.1), withVat(149.5, 8.1)]).toEqual([161.07, 85.4, 301.6, 161.61]);
    const text = monthlyFee(149, "CHF", 8.1);
    expect(text).toContain("zzgl. 8,1 % MWST");
    expect(text).toMatch(/161\.07 pro Monat inkl\. MWST\.$/);
    expect(monthlyFee(149, "CHF", null)).toMatch(/149 pro Monat\.$/);
    expect(monthlyFee(null, "CHF", 8.1)).toBe("Monatlicher Betrag gemäss Angebot.");
  });
});

describe("camera health cron", () => {
  const call = (token?: string) => CRON(new Request(`${origin}/api/cron/camera-health`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
  const secret = "cron-secret-0123456789";
  const pending = { alert_id: "a1", gym_name: "Atlas", camera_name: "Kraft", last_seen_at: "2026-01-01T07:00:00Z", emails: ["owner@atlas.ch"] };

  it("is closed without a secret or with a wrong token", async () => {
    expect((await call(secret)).status).toBe(503);
    vi.stubEnv("CRON_SECRET", secret);
    expect((await call()).status).toBe(401);
    expect((await call("wrong-secret-0123456789")).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("accepts the database timer once per code, without CRON_SECRET", async () => {
    const code = "ab".repeat(24);
    const timer = (value: string) => CRON(new Request(`${origin}/api/cron/camera-health`, { method: "POST", headers: { "x-gymora-timer": value } }));
    rpcByName({ claim_app_timer_call: { data: true, error: null }, sync_camera_alerts: { data: { resolved: 0, opened: 0, pending: [] }, error: null } });
    expect((await timer(code)).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("claim_app_timer_call", { p_job: "camera-health", p_code: code });
    for (const answer of [{ data: false, error: null }, { data: null, error: { code: "PGRST202" } }]) {
      db.rpc.mockClear(); rpcByName({ claim_app_timer_call: answer });
      expect((await timer(code)).status).toBe(401);
      expect(db.rpc).not.toHaveBeenCalledWith("sync_camera_alerts", expect.anything());
    }
    db.rpc.mockClear();
    expect((await timer("nonsense")).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("marks alerts as portal-only when no e-mail is configured", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    vi.stubEnv("BREVO_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    rpcByName({ sync_camera_alerts: { data: { resolved: 1, opened: 1, pending: [pending] }, error: null } });
    expect(await (await call(secret)).json()).toEqual({ ok: true, resolved: 1, opened: 1, notified: 1, emailed: 0 });
    expect(db.rpc).toHaveBeenCalledWith("sync_camera_alerts", { p_minutes: 30 });
    expect(db.rpc).toHaveBeenCalledWith("mark_camera_alert_notified", { p_alert_id: "a1", p_email_sent: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends one e-mail per new alert through Brevo", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    vi.stubEnv("BREVO_API_KEY", "xkeysib-test");
    vi.stubEnv("CAMERA_ALERT_FROM", "Gymora <alarm@gymora.example>");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    rpcByName({ sync_camera_alerts: { data: { resolved: 0, opened: 1, pending: [pending] }, error: null } });
    expect((await (await call(secret)).json()).emailed).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("xkeysib-test");
    const mail = JSON.parse(String(init.body));
    expect(mail).toMatchObject({ sender: { name: "Gymora", email: "alarm@gymora.example" }, to: [{ email: "owner@atlas.ch" }], subject: "Kamera offline: Kraft (Atlas)" });
    expect(mail.textContent).toContain("https://gymora.example/gym/kameras");
    expect(db.rpc).toHaveBeenCalledWith("mark_camera_alert_notified", { p_alert_id: "a1", p_email_sent: true });
  });
});

describe("Stripe webhook routing", () => {
  const secret = "whsec_test_secret";
  const stripe = new Stripe("sk_test_dummy");
  const signed = (object: unknown, type = "customer.subscription.updated") => {
    const payload = JSON.stringify({ id: "evt_c", object: "event", type, created: 1769904100, data: { object } });
    return new Request(`${origin}/api/stripe/webhook`, { method: "POST", headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret }) }, body: payload });
  };

  it("recognises camera package objects in every shape", () => {
    expect(isCameraPackageEvent({ metadata: { kind: "camera_package" } })).toBe(true);
    expect(isCameraPackageEvent({ metadata: {}, parent: { subscription_details: { metadata: { kind: "camera_package" } } } })).toBe(true);
    expect(isCameraPackageEvent({ subscription_details: { metadata: { kind: "camera_package" } } })).toBe(true);
    expect(isCameraPackageEvent({ metadata: { plan_id: "p", user_id: "u" } })).toBe(false);
    expect(isCameraPackageEvent(null)).toBe(false);
  });

  it("sends camera package events to their own function and member events to the existing one", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
    db.rpc.mockResolvedValue({ data: true, error: null });
    await WEBHOOK(signed({ id: "in_1", metadata: {}, parent: { subscription_details: { metadata: { kind: "camera_package", order_id: order } } } }, "invoice.payment_failed"));
    expect(db.rpc).toHaveBeenLastCalledWith("apply_camera_billing_event", expect.objectContaining({ p_event_id: "evt_c", p_type: "invoice.payment_failed", p_created: 1769904100 }));
    await WEBHOOK(signed({ id: "sub_1", metadata: { plan_id: "p" } }));
    expect(db.rpc).toHaveBeenLastCalledWith("apply_stripe_event", expect.objectContaining({ p_type: "customer.subscription.updated" }));
    db.rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await (await WEBHOOK(signed({ id: "cs_1", metadata: { kind: "camera_package" } }, "checkout.session.completed"))).json()).toEqual({ received: true, duplicate: true });
  });
});

describe("camera phase 2 helpers and demo data", () => {
  it("requires every check, the display only when it was ordered", () => {
    expect(checksPassed({ checks: [] }, false)).toBe(false);
    expect(checksPassed({ checks: [{ ...check, display_ok: null }] }, false)).toBe(true);
    expect(checksPassed({ checks: [{ ...check, display_ok: null }] }, true)).toBe(false);
    expect(checksPassed({ checks: [{ ...check, display_ok: false }] }, false)).toBe(false);
    expect(checksPassed({ checks: [check, { ...check, zones_visible: false }] }, true)).toBe(false);
  });

  it("offers the subscription only after acceptance and while it is not running", () => {
    expect(billingPossible({ status: "quoted", billing_status: "none", quote_monthly: 149 })).toBe(false);
    expect(billingPossible({ status: "accepted", billing_status: "none", quote_monthly: 149 })).toBe(true);
    expect(billingPossible({ status: "live", billing_status: "pending", quote_monthly: 149 })).toBe(true);
    expect(billingPossible({ status: "live", billing_status: "active", quote_monthly: 149 })).toBe(false);
    expect(billingPossible({ status: "installed", billing_status: "cancelled", quote_monthly: 0 })).toBe(false);
  });

  it("has presentation data for the new parts", () => {
    const data = demoCameraData();
    expect(data.phase2).toBe(true);
    expect(data.installers?.[0].members).toHaveLength(1);
    const installed = data.orders.find(item => item.status === "installed");
    const acceptance = data.acceptances?.find(item => item.order_id === installed?.id);
    expect(acceptance && checksPassed(acceptance, Boolean(installed?.display_wanted))).toBe(true);
    expect(data.alerts?.some(alert => !alert.resolved_at)).toBe(true);
    expect(demoPhotos("demo-order-2")).toHaveLength(3);
    expect(demoPhotos("demo-order-2")[0].url).toMatch(/^data:image\/svg\+xml/);
  });
});
