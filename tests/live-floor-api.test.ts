import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => { throw new Error("service role must not be used for zone editing"); } }));
import { POST } from "@/app/api/live-floor/route";

const device = "a0000011-0000-4000-8000-000000000011";
const camera = "a1111111-1111-4111-8111-111111111111";
const gym = "b1111111-1111-4111-8111-111111111111";
const zone = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.5]];
const post = (body: unknown, origin = "https://gymora.example") => POST(new Request("https://gymora.example/api/live-floor", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const updates = () => db.calls.filter(call => call.method === "update").map(call => call.args[0]);

beforeEach(() => { db.reset(); db.role = "gym_owner"; });

describe("zone editor API", () => {
  it("requires a session from the same origin", async () => {
    expect((await post({ action: "update_device", device_id: device, name: "Bank" }, "https://evil.example")).status).toBe(403);
    db.user = null;
    expect((await post({ action: "update_device", device_id: device, name: "Bank" })).status).toBe(401);
  });

  it("updates name, zone and limit, and reports devices outside the caller's gyms as forbidden", async () => {
    db.tables.gym_devices = { data: [{ id: device }], error: null };
    const response = await post({ action: "update_device", device_id: device, name: "Bankdrücken", zone_polygon: zone, max_minutes: 15 });
    expect(response.status).toBe(200);
    expect(updates()[0]).toMatchObject({ name: "Bankdrücken", zone_polygon: zone, max_minutes: 15 });
    expect((await post({ action: "update_device", device_id: device, max_minutes: null })).status).toBe(200);
    expect(updates()[1]).toMatchObject({ max_minutes: null });
    db.tables.gym_devices = { data: [], error: null }; // row level security: no row changed
    expect((await post({ action: "update_device", device_id: device, name: "Übernommen" })).status).toBe(403);
  });

  it("rejects invalid limits, zones and empty updates", async () => {
    for (const body of [
      { action: "update_device", device_id: device, max_minutes: 0 },
      { action: "update_device", device_id: device, max_minutes: 241 },
      { action: "update_device", device_id: device, zone_polygon: [[0.1, 0.1], [0.2, 0.2]] },
      { action: "update_device", device_id: device, zone_polygon: [[0.1, 0.1], [1.2, 0.2], [0.3, 0.3]] },
      { action: "update_device", device_id: device },
      { action: "delete_device", device_id: "not-a-uuid" },
      { action: "drop_everything" },
    ]) expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    expect(updates()).toEqual([]);
  });

  it("deletes devices and only empty cameras", async () => {
    db.tables.gym_devices = { data: [{ id: device }], error: null };
    expect((await post({ action: "delete_device", device_id: device })).status).toBe(200);
    db.tables.gym_devices = { data: null, error: null, count: 2 } as never;
    const blocked = await post({ action: "delete_camera", camera_id: camera });
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: "camera_has_devices", devices: 2 });
    db.tables.gym_devices = { data: null, error: null, count: 0 } as never;
    db.tables.gym_cameras = { data: [{ id: camera }], error: null };
    expect((await post({ action: "delete_camera", camera_id: camera })).status).toBe(200);
    db.tables.gym_cameras = { data: [], error: null };
    expect((await post({ action: "delete_camera", camera_id: camera })).status).toBe(403);
  });

  it("creates devices with a limit and explains a missing migration", async () => {
    db.tables.gym_cameras = { data: { id: camera }, error: null };
    db.tables.gym_devices = { data: { id: device, name: "Laufband", gym_id: gym, camera_id: camera }, error: null };
    const created = await post({ action: "create_device", gym_id: gym, camera_id: camera, name: "Laufband", category: "Cardio", zone_polygon: zone, max_minutes: 30 });
    expect(created.status).toBe(201);
    expect(db.calls.find(call => call.method === "insert")?.args[0]).toMatchObject({ max_minutes: 30, occupancy: "offline", camera_id: camera });
    db.tables.gym_devices = { data: null, error: { code: "42703", message: "column max_minutes does not exist" } };
    expect((await post({ action: "update_device", device_id: device, max_minutes: 20 })).status).toBe(503);
  });
});
