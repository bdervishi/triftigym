import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

const ingestSchema = z.object({
  camera_id: z.string().uuid(),
  observations: z.array(z.object({
    device_id: z.string().uuid(),
    occupancy: z.enum(["available", "occupied", "clearing", "offline"]),
    confidence: z.number().min(0).max(1).optional(),
    occupied_since: z.string().datetime().nullable().optional(),
  })).max(100),
});

function validToken(request: Request) {
  const expected = process.env.LIVE_FLOOR_INGEST_TOKEN;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { data, error } = await supabase.from("gym_devices").select("id,gym_id,name,category,occupancy,confidence,occupied_since,last_observed_at,updated_at,gyms(name,city),gym_cameras(last_seen_at,enabled)").order("name");
    if (error) throw error;
    const now = Date.now();
    const devices = (data ?? []).map((device) => {
      const camera = Array.isArray(device.gym_cameras) ? device.gym_cameras[0] : device.gym_cameras;
      const fresh = Boolean(camera?.enabled && camera.last_seen_at && now - Date.parse(camera.last_seen_at) < 20_000);
      return { ...device, occupancy: fresh ? device.occupancy : "offline", camera_online: fresh };
    });
    return NextResponse.json({ devices, source: "supabase" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("live floor query failed", error);
    return NextResponse.json({ error: "live_floor_unavailable" }, { status: 503 });
  }
}

// Camera worker sends only anonymous zone occupancy, never frames or person identifiers.
export async function POST(request: Request) {
  if (!validToken(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = ingestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload", details: parsed.error.flatten() }, { status: 400 });
  try {
    const admin = createAdminSupabaseClient();
    const { camera_id, observations } = parsed.data;
    const { data: camera, error: cameraError } = await admin.from("gym_cameras").select("id,enabled").eq("id", camera_id).single();
    if (cameraError || !camera?.enabled) return NextResponse.json({ error: "camera_not_enabled" }, { status: 403 });
    const deviceIds = [...new Set(observations.map(item => item.device_id))];
    if (deviceIds.length !== observations.length) return NextResponse.json({ error: "duplicate_device" }, { status: 400 });
    const { data: devices, error: deviceError } = await admin.from("gym_devices").select("id,camera_id").in("id", deviceIds);
    if (deviceError) throw deviceError;
    if ((devices ?? []).length !== deviceIds.length || (devices ?? []).some(device => device.camera_id !== camera_id)) {
      return NextResponse.json({ error: "device_camera_mismatch" }, { status: 403 });
    }
    const observedAt = new Date().toISOString();
    for (const item of observations) {
      const { error } = await admin.from("gym_devices").update({
        occupancy: item.occupancy,
        confidence: item.confidence ?? null,
        occupied_since: item.occupancy === "occupied" ? item.occupied_since ?? observedAt : null,
        last_observed_at: observedAt,
        updated_at: observedAt,
      }).eq("id", item.device_id).eq("camera_id", camera_id);
      if (error) throw error;
    }
    const { error: heartbeatError } = await admin.from("gym_cameras").update({ last_seen_at: observedAt }).eq("id", camera_id);
    if (heartbeatError) throw heartbeatError;
    return NextResponse.json({ accepted: observations.length, observed_at: observedAt });
  } catch (error) {
    console.error("live floor ingest failed", error);
    return NextResponse.json({ error: "ingest_failed" }, { status: 500 });
  }
}
