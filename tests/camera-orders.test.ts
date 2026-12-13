import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
import { GET, POST } from "@/app/api/camera-orders/route";
import { demoCameraData, isOpen, nextStep, stepIndex, suggestPackage } from "@/lib/camera/orders";

const gym = "b1111111-1111-4111-8111-111111111111";
const order = "c1111111-1111-4111-8111-111111111111";
const post = (body: unknown, origin = "https://gymora.example") => POST(new Request("https://gymora.example/api/camera-orders", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const request = {
  action: "request", gym_id: gym, package_id: "standard", device_count: 18, floor_area_m2: 650, ceiling_height_m: 3.4,
  network_ready: true, display_wanted: true, pose_wanted: false, preferred_period: "Januar", contact_name: "Max Manager", contact_phone: "+41 79 111 11 11", message: "",
};

beforeEach(() => db.reset());

describe("camera package requests", () => {
  it("needs a session and the same origin", async () => {
    expect((await post(request, "https://evil.example")).status).toBe(403);
    db.user = null;
    expect((await post(request)).status).toBe(401);
    expect((await GET()).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("validates the request before calling the database", async () => {
    const bad = await post({ ...request, device_count: 0, contact_phone: "call me" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields).toEqual(expect.arrayContaining(["device_count", "contact_phone"]));
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("sends a valid request to the database function and maps refusals", async () => {
    db.rpc.mockResolvedValueOnce({ data: order, error: null });
    const created = await post(request);
    expect([created.status, await created.json()]).toEqual([201, { order_id: order }]);
    expect(db.rpc).toHaveBeenCalledWith("request_camera_package", expect.objectContaining({ p_gym_id: gym, p_package_id: "standard", p_device_count: 18, p_contact_name: "Max Manager" }));
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55000", message: "order_open" } });
    const open = await post(request);
    expect([open.status, (await open.json()).error]).toEqual([409, "order_open"]);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "forbidden" } });
    expect((await post(request)).status).toBe(403);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42883", message: "function does not exist" } });
    const missing = await post(request);
    expect([missing.status, (await missing.json()).error]).toEqual([503, "camera_not_installed"]);
  });

  it("lets studios answer a quote; only the owner may decide", async () => {
    expect((await post({ action: "respond", order_id: order, decision: "maybe" })).status).toBe(400);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "owner_required" } });
    const manager = await post({ action: "respond", order_id: order, decision: "accept" });
    expect([manager.status, (await manager.json()).error]).toEqual([403, "owner_required"]);
    db.rpc.mockResolvedValueOnce({ data: "accepted", error: null });
    const owner = await post({ action: "respond", order_id: order, decision: "accept", message: "Passt" });
    expect([owner.status, await owner.json()]).toEqual([200, { status: "accepted" }]);
    expect(db.rpc).toHaveBeenLastCalledWith("respond_camera_order", { p_order_id: order, p_action: "accept", p_message: "Passt" });
  });
});

describe("admin pipeline", () => {
  it("updates only the given fields and treats zero changed rows as forbidden", async () => {
    db.tables.camera_orders = { data: [{ id: order }], error: null };
    const ok = await post({ action: "admin_update", order_id: order, status: "quoted", quote_setup: 3990, quote_monthly: 149 });
    expect(ok.status).toBe(200);
    expect(db.calls).toContainEqual({ table: "camera_orders", method: "update", args: [{ status: "quoted", quote_setup: 3990, quote_monthly: 149 }] });
    db.tables.camera_orders = { data: [], error: null };
    expect((await post({ action: "admin_update", order_id: order, installer_name: "Partner AG" })).status).toBe(403);
    expect((await post({ action: "admin_update", order_id: order })).status).toBe(400);
    db.tables.camera_orders = { data: null, error: { code: "23514", message: "quote_incomplete" } };
    const incomplete = await post({ action: "admin_update", order_id: order, status: "quoted" });
    expect([incomplete.status, (await incomplete.json()).error]).toEqual([400, "quote_incomplete"]);
  });

  it("writes notes with the acting admin and rejects duplicate camera models", async () => {
    db.tables.camera_order_events = { data: [{ id: "n1" }], error: null };
    expect((await post({ action: "admin_note", order_id: order, message: "Termin bestätigt", internal: true })).status).toBe(201);
    expect(db.calls).toContainEqual({ table: "camera_order_events", method: "insert", args: [{ order_id: order, kind: "note", message: "Termin bestätigt", internal: true, actor_id: "user-1" }] });
    db.tables.camera_models = { data: null, error: { code: "23505", message: "duplicate key" } };
    const duplicate = await post({ action: "model_create", manufacturer: "Testcam", model: "T-400", specs: "4 MP", notes: "", status: "approved" });
    expect([duplicate.status, (await duplicate.json()).error]).toEqual([409, "duplicate_model"]);
    expect((await post({ action: "package_update", package_id: "standard", setup_price: -1 })).status).toBe(400);
  });

  it("lists studios a non-admin may request for and marks owners", async () => {
    db.tables.camera_packages = { data: demoCameraData().packages, error: null };
    db.tables.camera_models = { data: [], error: null };
    db.tables.camera_orders = { data: [{ id: order, gym_id: gym, status: "requested", gyms: { name: "CO Studio", city: "Bern" } }], error: null };
    db.tables.camera_order_events = { data: [], error: null };
    db.tables.gym_staff = { data: [{ gym_id: gym, role: "gym_manager" }], error: null };
    db.tables.gyms = { data: [{ id: gym, name: "CO Studio", city: "Bern", owner_id: "someone-else" }], error: null };
    const body = await (await GET()).json();
    expect(body.admin).toBe(false);
    expect(body.gyms).toEqual([{ id: gym, name: "CO Studio", city: "Bern", owner: false }]);
    expect(body.orders[0].gym).toEqual({ name: "CO Studio", city: "Bern" });
    expect(db.calls).toContainEqual({ table: "gyms", method: "or", args: [`owner_id.eq.user-1,id.in.(${gym})`] });
  });

  it("reports a missing migration as not available", async () => {
    db.tables.camera_packages = { data: null, error: { code: "42P01", message: "relation does not exist" } };
    expect(await (await GET()).json()).toEqual({ available: false });
  });
});

describe("order helpers", () => {
  it("suggests the smallest package that covers the devices", () => {
    const { packages } = demoCameraData();
    expect(suggestPackage(packages, 8)?.id).toBe("starter");
    expect(suggestPackage(packages, 20)?.id).toBe("standard");
    expect(suggestPackage(packages, 90)?.id).toBe("pro");
    expect(suggestPackage(packages.map(item => item.id === "standard" ? { ...item, active: false } : item), 20)?.id).toBe("pro");
  });

  it("describes progress and the next step", () => {
    expect(stepIndex("quoted")).toBe(1);
    expect(stepIndex("cancelled")).toBe(-1);
    expect(isOpen({ status: "installed" })).toBe(true);
    expect(isOpen({ status: "live" })).toBe(false);
    expect(nextStep({ status: "quoted", site_visit_at: null, installation_at: null }, false)).toContain("Studio-Inhaber");
    expect(nextStep({ status: "installation", site_visit_at: null, installation_at: null }, true)).toContain("wird geplant");
  });
});
