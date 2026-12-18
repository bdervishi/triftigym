import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";
import { safeRedirectPath } from "@/lib/safe-redirect";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
import { GET, POST } from "@/app/api/gym/qr/route";
import { POST as checkin } from "@/app/api/checkins/route";

const locationId = "c0bce1a3-8080-4d6a-a6d0-000000000701";
const post = (path: string, body: unknown, origin = "https://gymora.example") => new Request(`https://gymora.example${path}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });

beforeEach(() => { db.reset(); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example"); });
afterEach(() => vi.unstubAllEnvs());

describe("Gym QR codes", () => {
  it("are only issued to gym teams and admins", async () => {
    db.role = "member";
    expect((await POST(post("/api/gym/qr", { locationId }))).status).toBe(403);
    expect((await GET()).status).toBe(403);
    db.user = null;
    expect((await POST(post("/api/gym/qr", { locationId }))).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests", async () => {
    db.role = "gym_owner";
    expect((await POST(post("/api/gym/qr", { locationId }, "https://evil.example"))).status).toBe(403);
  });
  it("are not issued for unapproved gyms or inactive locations", async () => {
    db.role = "gym_owner";
    db.tables.gym_locations = { data: { id: locationId, active: true, gyms: { status: "under_review" } }, error: null };
    expect((await POST(post("/api/gym/qr", { locationId }))).status).toBe(409);
    db.tables.gym_locations = { data: { id: locationId, active: false, gyms: { status: "approved" } }, error: null };
    expect((await POST(post("/api/gym/qr", { locationId }))).status).toBe(409);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("issues a random, short-lived code and a scannable check-in link", async () => {
    db.role = "gym_manager";
    db.tables.gym_locations = { data: { id: locationId, active: true, gyms: { status: "approved" } }, error: null };
    const before = Date.now();
    const response = await POST(post("/api/gym/qr", { locationId }));
    expect(response.status).toBe(200);
    const body = await response.json();
    const [fn, args] = db.rpc.mock.calls[0] as [string, { p_location_id: string; p_plain_token: string; p_valid_until: string }];
    expect(fn).toBe("issue_gym_qr_token");
    expect(args.p_location_id).toBe(locationId);
    expect(args.p_plain_token).toBe(body.token);
    expect(body.token.length).toBeGreaterThanOrEqual(32);
    expect(Date.parse(args.p_valid_until) - before).toBeLessThanOrEqual(5 * 60 * 1000);
    expect(body.checkinUrl).toBe(`https://gymora.example/member/activity?code=${body.token}`);
    expect(body.svg).toContain("<svg");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const second = await (await POST(post("/api/gym/qr", { locationId }))).json();
    expect(second.token).not.toBe(body.token);
  });
  it("adds a short code to type in, from an alphabet without look-alike characters", async () => {
    db.role = "gym_manager";
    db.tables.gym_locations = { data: { id: locationId, active: true, gyms: { status: "approved" } }, error: null };
    const body = await (await POST(post("/api/gym/qr", { locationId }))).json();
    const [, args] = db.rpc.mock.calls[0] as [string, { p_short_code: string }];
    expect(args.p_short_code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(body.shortCode).toBe(`${args.p_short_code.slice(0, 4)}-${args.p_short_code.slice(4)}`);
  });
  it("still issues the QR code before migration 0026", async () => {
    db.role = "gym_manager";
    db.tables.gym_locations = { data: { id: locationId, active: true, gyms: { status: "approved" } }, error: null };
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "missing" } }).mockResolvedValueOnce({ data: "token-id", error: null });
    const response = await POST(post("/api/gym/qr", { locationId }));
    expect(response.status).toBe(200);
    expect((await response.json()).shortCode).toBeNull();
    expect(db.rpc.mock.calls[1][1]).not.toHaveProperty("p_short_code");
  });
  it("reports locations the user does not manage as forbidden", async () => {
    db.role = "gym_manager";
    db.tables.gym_locations = { data: { id: locationId, active: true, gyms: { status: "approved" } }, error: null };
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not_authorized" } });
    expect((await POST(post("/api/gym/qr", { locationId }))).status).toBe(403);
  });
  it("lists only the user's own locations", async () => {
    db.role = "gym_owner";
    db.tables.gyms = { data: [{ id: "gym-own" }], error: null };
    db.tables.gym_staff = { data: [{ gym_id: "gym-team" }], error: null };
    db.tables.gym_locations = { data: [{ id: locationId, name: "Hauptstandort", city: "Zürich", active: true, gym_id: "gym-own", gyms: { name: "Urban", status: "approved" } }], error: null };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ locations: [{ id: locationId, name: "Hauptstandort", city: "Zürich", active: true, gym_id: "gym-own", gym_name: "Urban", gym_status: "approved" }] });
    expect(db.calls).toContainEqual({ table: "gym_locations", method: "in", args: ["gym_id", ["gym-own", "gym-team"]] });
  });
});

describe("Member check-in feedback", () => {
  const body = { qrToken: "x".repeat(43), idempotencyKey: "4f7f2a8e-2f4b-4a5e-9d6c-3c2b1a0f9e8d" };
  it("explains expired codes and missing memberships", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "qr_not_valid" } });
    let response = await checkin(post("/api/checkins", body));
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/abgelaufen/);
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "membership_not_active" } });
    response = await checkin(post("/api/checkins", body));
    expect((await response.json()).error).toMatch(/keine aktive Mitgliedschaft/);
  });
  it("accepts a typed short code and explains a wrong one or too many attempts", async () => {
    db.rpc.mockResolvedValue({ data: { error: "qr_not_valid" }, error: null });
    let response = await checkin(post("/api/checkins", { ...body, qrToken: " k7p4-qx9m " }));
    expect(response.status).toBe(422);
    expect((await response.json()).reason).toBe("qr_not_valid");
    expect(db.rpc).toHaveBeenCalledWith("process_checkin", expect.objectContaining({ p_qr_token: "k7p4-qx9m" }));
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "too_many_attempts" } });
    response = await checkin(post("/api/checkins", { ...body, qrToken: "K7P4QX9M" }));
    expect((await response.json()).error).toMatch(/Zu viele falsche Codes/);
    expect((await checkin(post("/api/checkins", { ...body, qrToken: "K7P4" }))).status).toBe(400);
  });
  it("does not leak unexpected database errors", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    const json = await (await checkin(post("/api/checkins", body))).json();
    expect(json.error).not.toContain("internal detail");
    expect(json.reason).toBeUndefined();
  });
});

describe("Return to a scanned check-in link after login", () => {
  it("keeps the code in a same-site path and rejects foreign targets", () => {
    expect(safeRedirectPath("/member/activity?code=abc_DEF-123", "")).toBe("/member/activity?code=abc_DEF-123");
    expect(safeRedirectPath("//evil.example/member", "")).toBe("");
    expect(safeRedirectPath("https://evil.example", "")).toBe("");
  });
});
