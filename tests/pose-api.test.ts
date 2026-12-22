import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", async () => ({ createAdminSupabaseClient: (await import("./helpers/supabase-mock")).mockClient }));
import { GET as memberGet, POST as memberPost } from "@/app/api/pose/route";
import { GET as workerGet, POST as workerPost } from "@/app/api/live-floor/pose/route";
import { POSE_CONSENT_VERSION, suggestExercise } from "@/lib/live-floor/pose";

const device = "96000001-0000-4000-8000-000000000001";
const camera = "95111111-1111-4111-8111-111111111111";
const session = "97000001-0000-4000-8000-000000000001";
const member = (body: unknown, origin = "https://gymora.example") => memberPost(new Request("https://gymora.example/api/pose", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const worker = (method: "GET" | "POST", body?: unknown, token = "camera-secret") => {
  const url = `https://gymora.example/api/live-floor/pose?camera_id=${camera}`;
  const request = new Request(url, { method, headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  return method === "GET" ? workerGet(request) : workerPost(request);
};

beforeEach(() => { db.reset(); vi.stubEnv("LIVE_FLOOR_INGEST_TOKEN", "camera-secret"); });
afterEach(() => vi.unstubAllEnvs());

describe("member repetition counting", () => {
  it("needs a session, the same origin and the current consent text", async () => {
    expect((await member({ action: "grant_consent", version: POSE_CONSENT_VERSION }, "https://evil.example")).status).toBe(403);
    expect((await member({ action: "grant_consent", version: "2020-01" })).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
    expect((await member({ action: "grant_consent", version: POSE_CONSENT_VERSION })).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("grant_pose_consent", { p_version: POSE_CONSENT_VERSION });
    db.user = null;
    expect((await member({ action: "end", session_id: session })).status).toBe(401);
    expect((await memberGet()).status).toBe(401);
  });

  it("starts sets only for known exercises and explains refusals", async () => {
    expect((await member({ action: "start", device_id: device, exercise: "deadlift" })).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "consent_required" } });
    expect((await member({ action: "start", device_id: device, exercise: "squat" })).status).toBe(403);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55000", message: "device_busy" } });
    const busy = await member({ action: "start", device_id: device, exercise: "squat" });
    expect([busy.status, (await busy.json()).error]).toEqual([409, "device_busy"]);
    db.rpc.mockResolvedValueOnce({ data: session, error: null });
    const started = await member({ action: "start", device_id: device, exercise: "squat" });
    expect([started.status, await started.json()]).toEqual([201, { session_id: session }]);
    expect(db.rpc).toHaveBeenLastCalledWith("start_pose_session", { p_device_id: device, p_exercise: "squat" });
  });

  it("revokes with history deletion by default and reports a missing migration", async () => {
    await member({ action: "revoke_consent" });
    expect(db.rpc).toHaveBeenCalledWith("revoke_pose_consent", { p_delete_history: true });
    db.tables.pose_consents = { data: null, error: { code: "PGRST205", message: "missing" } };
    expect(await (await memberGet()).json()).toEqual({ available: false });
  });

  it("suggests exercises from the device and skips cardio machines", () => {
    expect([suggestExercise("Beinpresse", "Kraft"), suggestExercise("Bankdrücken", "Kraft"), suggestExercise("Latzug", "Kraft"), suggestExercise("Laufband 2", "Cardio"), suggestExercise("Rudergerät", "Cardio")])
      .toEqual(["leg_press", "bench_press", "lat_pulldown", null, null]);
  });
});

describe("camera worker counts", () => {
  const answerCheck = (result: string | null, code?: string) => db.rpc.mockImplementation(async (...args: unknown[]) => args[0] === "check_camera_worker" ? { data: result, error: code ? { code } : null } : { data: null, error: null });
  beforeEach(() => answerCheck("ok"));

  it("accepts a studio key only for that studio's cameras", async () => {
    const key = `gymcam_${"ab".repeat(24)}`;
    db.tables.gym_cameras = { data: { id: camera, enabled: true }, error: null };
    db.tables.gym_devices = { data: [], error: null };
    expect((await worker("GET", undefined, key)).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("check_camera_worker", { p_camera_id: camera, p_key: key });
    answerCheck("wrong_gym");
    expect((await worker("GET", undefined, key)).status).toBe(403);
    expect((await worker("POST", { camera_id: camera, updates: [] }, key)).status).toBe(403);
    answerCheck("invalid");
    expect((await worker("GET", undefined, key)).status).toBe(401);
    // The shared token is refused once the studio uses its own key, and still works before migration 0031.
    expect((await worker("GET")).status).toBe(401);
    answerCheck(null, "PGRST202");
    expect((await worker("GET")).status).toBe(200);
    expect((await worker("GET", undefined, key)).status).toBe(401);
  });

  it("require the camera token and an enabled camera", async () => {
    expect((await worker("GET", undefined, "wrong")).status).toBe(401);
    db.tables.gym_cameras = { data: { id: camera, enabled: false }, error: null };
    expect((await worker("GET")).status).toBe(403);
  });

  it("hand out sets of this camera without saying who trains", async () => {
    db.tables.gym_cameras = { data: { id: camera, enabled: true }, error: null };
    db.tables.gym_devices = { data: [{ id: device }], error: null };
    db.tables.pose_sessions = { data: [{ id: session, device_id: device, exercise: "squat", reps: 3, hints: {} }], error: null };
    const response = await worker("GET");
    expect(response.status).toBe(200);
    expect((await response.json()).sessions).toHaveLength(1);
    const columns = db.calls.find(call => call.table === "pose_sessions" && call.method === "select")?.args[0] as string;
    expect(columns).not.toContain("user_id");
    expect(db.rpc).toHaveBeenCalledWith("expire_pose_sessions");
  });

  it("store counts only for active sets on this camera and mark new hints", async () => {
    db.tables.gym_cameras = { data: { id: camera, enabled: true }, error: null };
    db.tables.gym_devices = { data: [{ id: device }], error: null };
    db.tables.pose_sessions = { data: [{ id: session, device_id: device, status: "active", hints: { too_fast: 1 } }], error: null };
    const other = "97000002-0000-4000-8000-000000000002";
    const response = await worker("POST", { camera_id: camera, updates: [
      { session_id: session, reps: 6, hints: { too_fast: 1, partial_range: 1 }, last_hint: "partial_range" },
      { session_id: other, reps: 99, hints: {} },
    ] });
    expect(await response.json()).toEqual({ accepted: 1 });
    const updates = db.calls.filter(call => call.method === "update").map(call => call.args[0]);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ reps: 6, last_hint: "partial_range" });
    expect((await worker("POST", { camera_id: camera, updates: [{ session_id: session, reps: 501, hints: {} }] })).status).toBe(400);
    expect((await worker("POST", { camera_id: camera, updates: [{ session_id: session, reps: 1, hints: { heart_rate: 80 } }] })).status).toBe(400);
  });
});
