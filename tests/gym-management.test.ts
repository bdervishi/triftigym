import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { db } from "./helpers/supabase-mock";
import { normaliseHours, openingHoursFor } from "@/lib/domain/gym-profile";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
const { PATCH: saveProfile } = await import("@/app/api/gym/profile/route");
const { POST: adminGym } = await import("@/app/api/admin/gyms/route");

const gymId = "a9666666-6666-4666-8666-666666666666";
const req = (path: string, method: string, body: unknown, origin = "https://gymora.example") => new Request(`https://gymora.example${path}`, { method, headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const profile = { gymId, description: "Kraft und Cardio.", address: "Neue Strasse 5", postalCode: "8004", city: "Zürich", phone: "+41 44 123 45 67", website: "https://studio.example", openingHours: { mon: "6:00 – 22:00", sat: "08.00-12.00 und 14-18", sun: "" } };

beforeEach(() => { db.reset(); db.role = "gym_owner"; });

describe("opening hours", () => {
  it("reads common spellings and stores one form", () => {
    expect(normaliseHours("6:00 – 22:00")).toBe("06:00-22:00");
    expect(normaliseHours("08.00-12.00 und 14-18")).toBe("08:00-12:00, 14:00-18:00");
    expect(normaliseHours("6 bis 22 Uhr")).toBe("06:00-22:00");
    expect(normaliseHours("")).toBe("");
    expect(normaliseHours("immer")).toBeNull();
    expect(normaliseHours("25:00-26:00")).toBeNull();
    expect(openingHoursFor({ mon: "06:00-22:00", tue: "kaputt" })).toEqual({ invalidDay: "Dienstag" });
  });
});

describe("studio profile", () => {
  it("saves through the RPC with normalised hours; closed days are left out", async () => {
    const response = await saveProfile(req("/api/gym/profile", "PATCH", profile));
    expect(response.status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("update_gym_profile", { p_gym_id: gymId, p_profile: {
      description: "Kraft und Cardio.", address: "Neue Strasse 5", postal_code: "8004", city: "Zürich", phone: "+41 44 123 45 67", website: "https://studio.example",
      opening_hours: { mon: "06:00-22:00", sat: "08:00-12:00, 14:00-18:00" } } });
  });

  it("refuses bad input before the database", async () => {
    expect((await saveProfile(req("/api/gym/profile", "PATCH", { ...profile, postalCode: "80" }))).status).toBe(400);
    expect((await saveProfile(req("/api/gym/profile", "PATCH", { ...profile, website: "http://insecure.example" }))).status).toBe(400);
    const hours = await saveProfile(req("/api/gym/profile", "PATCH", { ...profile, openingHours: { wed: "morgens" } }));
    expect(hours.status).toBe(400);
    expect((await hours.json()).error).toMatch(/Mittwoch/);
    expect((await saveProfile(req("/api/gym/profile", "PATCH", profile, "https://evil.example"))).status).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("maps the database answers", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not_allowed" } });
    expect((await saveProfile(req("/api/gym/profile", "PATCH", profile))).status).toBe(403);
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
    const before = await saveProfile(req("/api/gym/profile", "PATCH", profile));
    expect(before.status).toBe(503);
    expect((await before.json()).error).toMatch(/0028/);
  });
});

describe("admin gym actions", () => {
  beforeEach(() => { db.role = "platform_admin"; });

  it("changes the status with the reason and assigns owners by e-mail", async () => {
    expect((await adminGym(req("/api/admin/gyms", "POST", { action: "suspend", gymId, reason: "Vertrag ruht" }))).status).toBe(200);
    expect(db.rpc).toHaveBeenLastCalledWith("admin_set_gym_status", { p_gym_id: gymId, p_status: "suspended", p_reason: "Vertrag ruht" });
    await adminGym(req("/api/admin/gyms", "POST", { action: "reactivate", gymId }));
    expect(db.rpc).toHaveBeenLastCalledWith("admin_set_gym_status", { p_gym_id: gymId, p_status: "approved", p_reason: null });
    await adminGym(req("/api/admin/gyms", "POST", { action: "assign_owner", gymId, email: "owner@studio.example" }));
    expect(db.rpc).toHaveBeenLastCalledWith("admin_assign_gym_owner", { p_gym_id: gymId, p_email: "owner@studio.example" });
  });

  it("explains refused changes", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "location_required" } });
    const response = await adminGym(req("/api/admin/gyms", "POST", { action: "approve", gymId }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/Standort/);
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Administrator required" } });
    expect((await adminGym(req("/api/admin/gyms", "POST", { action: "approve", gymId }))).status).toBe(403);
    expect((await adminGym(req("/api/admin/gyms", "POST", { action: "delete", gymId }))).status).toBe(400);
  });
});
