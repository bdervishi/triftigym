import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

const ingestSchema = z.object({
  camera_id: z.guid(),
  observations: z.array(z.object({
    device_id: z.guid(),
    occupancy: z.enum(["available", "occupied", "clearing", "offline"]),
    confidence: z.number().min(0).max(1).optional(),
    occupied_since: z.string().datetime().nullable().optional(),
  })).max(100),
});
const cameraSchema = z.object({ gym_id: z.guid(), name: z.string().trim().min(2).max(100), source_kind: z.enum(["rtsp", "file_demo"]).default("rtsp") });
const deviceSchema = z.object({ gym_id: z.guid(), camera_id: z.guid(), name: z.string().trim().min(2).max(100), category: z.string().trim().min(2).max(40), zone_polygon: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(3).max(30) });

function validToken(request: Request) {
  const expected = process.env.LIVE_FLOOR_INGEST_TOKEN;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { data, error } = await supabase.from("gym_devices").select("id,gym_id,name,category,zone_polygon,occupancy,confidence,occupied_since,last_observed_at,updated_at,gyms(name,city),gym_cameras(id,name,last_seen_at,enabled)").order("name");
    if (error) throw error;
    const [{ data: gyms }, { data: cameras }] = await Promise.all([
      supabase.from("gyms").select("id,name,city").order("name"),
      supabase.from("gym_cameras").select("id,gym_id,name,enabled,last_seen_at").order("name"),
    ]);
    const now = Date.now();
    const devices = (data ?? []).map((device) => {
      const { gym_cameras: cameraJoin, gyms: gymJoin, ...rest } = device;
      const camera = Array.isArray(cameraJoin) ? cameraJoin[0] : cameraJoin;
      const gym = Array.isArray(gymJoin) ? gymJoin[0] : gymJoin;
      const fresh = Boolean(camera?.enabled && camera.last_seen_at && now - Date.parse(camera.last_seen_at) < 20_000);
      return { ...rest, occupancy: fresh ? device.occupancy : "offline", camera_online: fresh, camera: camera ? { id: camera.id, name: camera.name } : null, gym: gym ? { name: gym.name, city: gym.city } : null };
    });
    // Typical load per hour (aggregated over 4 weeks). Optional: missing before migration 0017, then simply left out.
    let forecast: Record<string, { hour: number; load: number }[]> = {};
    if (new URL(request.url).searchParams.get("forecast") === "1") {
      const { data: typical, error: forecastError } = await supabase.rpc("device_busy_forecast");
      if (!forecastError && typical && typeof typical === "object") forecast = typical as typeof forecast;
    }
    return NextResponse.json({ devices, gyms: gyms ?? [], cameras: cameras ?? [], forecast, source: "supabase" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("live floor query failed", error);
    return NextResponse.json({ error: "live_floor_unavailable" }, { status: 503 });
  }
}

// Camera worker sends only anonymous zone occupancy, never frames or person identifiers.
export async function POST(request: Request) {
  if (!request.headers.get("authorization")) {
    if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (body?.action === "create_camera") {
      const parsed = cameraSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "invalid_payload", details: parsed.error.flatten() }, { status: 400 });
      const { data, error } = await supabase.from("gym_cameras").insert({ gym_id: parsed.data.gym_id, name: parsed.data.name, source_kind: parsed.data.source_kind, enabled: true }).select("id,name,gym_id,source_kind,enabled").single();
      if (error) return NextResponse.json({ error: "camera_create_failed" }, { status: 403 });
      return NextResponse.json({ camera: data }, { status: 201 });
    }
    if (body?.action === "create_device") {
      const parsed = deviceSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "invalid_payload", details: parsed.error.flatten() }, { status: 400 });
      const { data: camera } = await supabase.from("gym_cameras").select("id").eq("id", parsed.data.camera_id).eq("gym_id", parsed.data.gym_id).maybeSingle();
      if (!camera) return NextResponse.json({ error: "camera_gym_mismatch" }, { status: 400 });
      const { data, error } = await supabase.from("gym_devices").insert({ gym_id: parsed.data.gym_id, camera_id: parsed.data.camera_id, name: parsed.data.name, category: parsed.data.category, zone_polygon: parsed.data.zone_polygon, occupancy: "offline" }).select("id,name,gym_id,camera_id").single();
      if (error) return NextResponse.json({ error: "device_create_failed" }, { status: 403 });
      return NextResponse.json({ device: data }, { status: 201 });
    }
  }
  if (!validToken(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = ingestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload", details: parsed.error.flatten() }, { status: 400 });
  try {
    const admin = createAdminSupabaseClient();
    const { camera_id, observations } = parsed.data;
    const { data: camera, error: cameraError } = await admin.from("gym_cameras").select("id,gym_id,enabled").eq("id", camera_id).single();
    if (cameraError || !camera?.enabled) return NextResponse.json({ error: "camera_not_enabled" }, { status: 403 });
    const deviceIds = [...new Set(observations.map(item => item.device_id))];
    if (deviceIds.length !== observations.length) return NextResponse.json({ error: "duplicate_device" }, { status: 400 });
    const { data: devices, error: deviceError } = await admin.from("gym_devices").select("id,camera_id,gym_id").in("id", deviceIds);
    if (deviceError) throw deviceError;
    if ((devices ?? []).length !== deviceIds.length || (devices ?? []).some(device => device.camera_id !== camera_id || device.gym_id !== camera.gym_id)) {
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
