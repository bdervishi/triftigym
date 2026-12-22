import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { refuseWorker, workerCredential } from "@/lib/live-floor/token";
import { HINT_KEYS, hintTotal } from "@/lib/live-floor/pose";

// Camera worker only (the studio's own key, or the shared LIVE_FLOOR_INGEST_TOKEN). It learns which sets run on its devices, never who trains,
// and sends back counts. Keypoints and images stay on the worker.
const count = z.number().int().min(0).max(10_000);
const updateSchema = z.object({
  camera_id: z.guid(),
  updates: z.array(z.object({
    session_id: z.guid(),
    reps: z.number().int().min(0).max(500),
    hints: z.object({ partial_range: count.optional(), too_fast: count.optional(), uneven: count.optional() }).strict(),
    last_hint: z.enum(HINT_KEYS).nullable().optional(),
  })).max(20),
});
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

async function cameraDevices(admin: ReturnType<typeof createAdminSupabaseClient>, cameraId: string) {
  const { data: camera } = await admin.from("gym_cameras").select("id,enabled").eq("id", cameraId).maybeSingle();
  if (!camera?.enabled) return null;
  const { data: devices, error } = await admin.from("gym_devices").select("id").eq("camera_id", cameraId);
  if (error) throw error;
  return (devices ?? []).map(device => device.id as string);
}

export async function GET(request: Request) {
  const credential = workerCredential(request);
  if (!credential) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const cameraId = z.guid().safeParse(new URL(request.url).searchParams.get("camera_id"));
  if (!cameraId.success) return NextResponse.json({ error: "invalid_camera" }, { status: 400 });
  try {
    const admin = createAdminSupabaseClient();
    const refused = await refuseWorker(admin, credential, cameraId.data);
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
    const devices = await cameraDevices(admin, cameraId.data);
    if (!devices) return NextResponse.json({ error: "camera_not_enabled" }, { status: 403 });
    const expired = await admin.rpc("expire_pose_sessions");
    if (expired.error && MISSING.has(expired.error.code ?? "")) return NextResponse.json({ error: "pose_not_installed" }, { status: 503 });
    if (!devices.length) return NextResponse.json({ sessions: [] }, { headers: { "Cache-Control": "no-store" } });
    const { data, error } = await admin.from("pose_sessions").select("id,device_id,exercise,reps,hints").eq("status", "active").in("device_id", devices);
    if (error) throw error;
    return NextResponse.json({ sessions: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("pose sessions query failed", error);
    return NextResponse.json({ error: "pose_unavailable" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const credential = workerCredential(request);
  if (!credential) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload", details: z.flattenError(parsed.error) }, { status: 400 });
  try {
    const admin = createAdminSupabaseClient();
    const refused = await refuseWorker(admin, credential, parsed.data.camera_id);
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
    const devices = await cameraDevices(admin, parsed.data.camera_id);
    if (!devices) return NextResponse.json({ error: "camera_not_enabled" }, { status: 403 });
    const ids = parsed.data.updates.map(update => update.session_id);
    if (!ids.length) return NextResponse.json({ accepted: 0 });
    const { data: sessions, error } = await admin.from("pose_sessions").select("id,device_id,status,hints").in("id", ids);
    if (error) throw error;
    const byId = new Map((sessions ?? []).map(session => [session.id as string, session]));
    const now = new Date().toISOString();
    let accepted = 0;
    for (const update of parsed.data.updates) {
      const session = byId.get(update.session_id);
      // Ended sets and sets on other cameras are skipped silently: the worker drops them at its next refresh.
      if (!session || session.status !== "active" || !devices.includes(session.device_id as string)) continue;
      const newHint = hintTotal(update.hints) > hintTotal(session.hints as Record<string, number>);
      const { error: updateError } = await admin.from("pose_sessions").update({
        reps: update.reps, hints: update.hints, last_update_at: now,
        ...(newHint && update.last_hint ? { last_hint: update.last_hint, last_hint_at: now } : {}),
      }).eq("id", update.session_id).eq("status", "active");
      if (updateError) throw updateError;
      accepted++;
    }
    return NextResponse.json({ accepted });
  } catch (error) {
    console.error("pose update failed", error);
    return NextResponse.json({ error: "pose_update_failed" }, { status: 500 });
  }
}
