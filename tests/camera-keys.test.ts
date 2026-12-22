import { beforeEach, describe, expect, it, vi } from "vitest";
import example from "@/live-floor-worker/payload.example.json";
import { db, mockClient } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => mockClient() }));
import { DELETE, GET, POST } from "@/app/api/live-floor/keys/route";
import { POST as ingest } from "@/app/api/live-floor/route";

const gym = "b1111111-1111-4111-8111-111111111111";
const url = "https://gymora.example/api/live-floor/keys";
const write = (handler: typeof POST, body: unknown, origin = "https://gymora.example") => handler(new Request(url, { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
beforeEach(() => db.reset());

describe("Camera keys of a studio", () => {
  it("creates, lists and revokes through the checked database functions", async () => {
    db.rpc.mockResolvedValue({ data: { id: "k1", key: "gymcam_x" }, error: null });
    const created = await write(POST, { gym_id: gym });
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toContain("no-store");
    expect(db.rpc).toHaveBeenCalledWith("create_camera_worker_key", { p_gym_id: gym });
    db.rpc.mockResolvedValue({ data: [{ id: "k1", hint: "abcd" }], error: null });
    expect(await (await GET(new Request(`${url}?gym_id=${gym}`))).json()).toEqual({ keys: [{ id: "k1", hint: "abcd" }] });
    expect((await write(DELETE, { key_id: gym })).status).toBe(200);
    expect(db.rpc).toHaveBeenLastCalledWith("revoke_camera_worker_key", { p_key_id: gym });
  });

  it("refuses other origins, visitors and people without the role", async () => {
    expect((await write(POST, { gym_id: gym }, "https://evil.example")).status).toBe(403);
    expect((await write(POST, { gym_id: "x" })).status).toBe(400);
    db.user = null;
    expect((await write(POST, { gym_id: gym })).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
    db.reset(); db.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await write(POST, { gym_id: gym })).status).toBe(403);
  });

  it("stops a studio key from reporting for another studio before anything is written", async () => {
    db.rpc.mockResolvedValue({ data: "wrong_gym", error: null });
    const response = await ingest(new Request("https://gymora.example/api/live-floor", { method: "POST", headers: { authorization: `Bearer gymcam_${"ab".repeat(24)}` }, body: JSON.stringify({ camera_id: gym, observations: [] }) }));
    expect(response.status).toBe(403);
    expect(db.calls).toEqual([]);
  });

  it("stores what the camera worker sends for free, used and just left devices", async () => {
    // The worker's own test builds exactly this file, so both sides are checked against the same message.
    const gymId = "b1111111-1111-4111-8111-111111111111";
    const send = (body: unknown) => ingest(new Request("https://gymora.example/api/live-floor", { method: "POST", headers: { authorization: `Bearer gymcam_${"ab".repeat(24)}` }, body: JSON.stringify(body) }));
    const saved = () => db.calls.filter(call => call.table === "gym_devices" && call.method === "update").map(call => call.args[0]);
    db.rpc.mockResolvedValue({ data: "ok", error: null });
    db.tables.gym_cameras = { data: { id: example.camera_id, gym_id: gymId, enabled: true }, error: null };
    db.tables.gym_devices = { data: example.observations.map(item => ({ id: item.device_id, camera_id: example.camera_id, gym_id: gymId })), error: null };
    expect((await send(example)).status).toBe(200);
    expect(saved()).toMatchObject([
      { occupancy: "available", confidence: null, occupied_since: null },
      { occupancy: "occupied", confidence: 0.35, occupied_since: "2026-12-22T18:00:00Z" },
      { occupancy: "clearing", confidence: null },
    ]);
    // Copies installed before the fix send null instead of leaving the field out.
    expect((await send({ ...example, observations: example.observations.map(item => ({ confidence: null, ...item })) })).status).toBe(200);
  });
});
