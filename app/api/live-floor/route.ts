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
const polygonSchema = z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(3).max(30);
// Minutes a device may be used before the Live Floor shows it yellow ("Sollte bald frei werden"); null = no limit.
const maxMinutesSchema = z.number().int().min(1).max(240).nullable();
const nameSchema = z.string().trim().min(2).max(100);
const categorySchema = z.string().trim().min(2).max(40);
const cameraSchema = z.object({ gym_id: z.guid(), name: nameSchema, source_kind: z.enum(["rtsp", "file_demo"]).default("rtsp") });
const cameraUpdateSchema = z.object({ camera_id: z.guid(), name: nameSchema.optional(), enabled: z.boolean().optional() })
  .refine(value => value.name !== undefined || value.enabled !== undefined, { message: "nothing_to_update" });
const deviceSchema = z.object({ gym_id: z.guid(), camera_id: z.guid(), name: nameSchema, category: categorySchema, zone_polygon: polygonSchema, max_minutes: maxMinutesSchema.optional() });
const deviceUpdateSchema = z.object({ device_id: z.guid(), name: nameSchema.optional(), category: categorySchema.optional(), zone_polygon: polygonSchema.optional(), max_minutes: maxMinutesSchema.optional() })
  .refine(value => ["name", "category", "zone_polygon", "max_minutes"].some(key => key in value && value[key as keyof typeof value] !== undefined), { message: "nothing_to_update" });
const deviceIdSchema = z.object({ device_id: z.guid() });
const cameraIdSchema = z.object({ camera_id: z.guid() });
const DEVICE_COLUMNS = "id,gym_id,camera_id,name,category,zone_polygon,max_minutes,occupancy,confidence,occupied_since,last_observed_at,updated_at,gyms(name,city),gym_cameras(id,name,last_seen_at,enabled)";
// Before migration 0018 there is no max_minutes column: the Live Floor keeps working without the limit.
const DEVICE_COLUMNS_LEGACY = "id,gym_id,camera_id,name,category,zone_polygon,occupancy,confidence,occupied_since,last_observed_at,updated_at,gyms(name,city),gym_cameras(id,name,last_seen_at,enabled)";
const UNDEFINED_COLUMN = "42703";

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
    const current = await supabase.from("gym_devices").select(DEVICE_COLUMNS).order("name");
    const { data, error } = current.error?.code === UNDEFINED_COLUMN ? await supabase.from("gym_devices").select(DEVICE_COLUMNS_LEGACY).order("name") : current;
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
    // Zone editor: which studios the caller may change (admins all, gym owners their own; managers read only).
    let manage: { admin: boolean; gyms: { gym_id: string; role: string }[] } | undefined;
    if (new URL(request.url).searchParams.get("manage") === "1") {
      const [{ data: profile }, { data: staff }] = await Promise.all([
        supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
        supabase.from("gym_staff").select("gym_id,role").eq("user_id", user.id),
      ]);
      manage = { admin: profile?.role === "platform_admin", gyms: staff ?? [] };
    }
    return NextResponse.json({ devices, gyms: gyms ?? [], cameras: cameras ?? [], forecast, manage, source: "supabase" }, { headers: { "Cache-Control": "no-store" } });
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
    const result = await manage(supabase, body);
    if (result) return result;
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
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

type ServerClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
const invalid = (error: z.ZodError) => NextResponse.json({ error: "invalid_payload", details: z.flattenError(error) }, { status: 400 });
// Row level security decides who may change what (platform admins and gym owners of that gym):
// an update or delete that touches no row means the record does not exist or is not the caller's.
const notAllowed = () => NextResponse.json({ error: "not_found_or_forbidden" }, { status: 403 });
const migrationMissing = () => NextResponse.json({ error: "zones_not_installed" }, { status: 503 });

// Zone editor actions with the caller's own session.
async function manage(supabase: ServerClient, body: Record<string, unknown> | null) {
  switch (body?.action) {
    case "create_camera": {
      const parsed = cameraSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      const { data, error } = await supabase.from("gym_cameras").insert({ gym_id: parsed.data.gym_id, name: parsed.data.name, source_kind: parsed.data.source_kind, enabled: true }).select("id,name,gym_id,source_kind,enabled").single();
      if (error) return NextResponse.json({ error: "camera_create_failed" }, { status: 403 });
      return NextResponse.json({ camera: data }, { status: 201 });
    }
    case "update_camera": {
      const parsed = cameraUpdateSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      const { camera_id, ...patch } = parsed.data;
      const { data, error } = await supabase.from("gym_cameras").update(patch).eq("id", camera_id).select("id,name,gym_id,enabled");
      if (error) return NextResponse.json({ error: "camera_update_failed" }, { status: 400 });
      if (!data?.length) return notAllowed();
      return NextResponse.json({ camera: data[0] });
    }
    case "delete_camera": {
      const parsed = cameraIdSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      // Devices would silently lose their camera: they have to be moved or deleted first.
      const { count } = await supabase.from("gym_devices").select("id", { count: "exact", head: true }).eq("camera_id", parsed.data.camera_id);
      if (count) return NextResponse.json({ error: "camera_has_devices", devices: count }, { status: 409 });
      const { data, error } = await supabase.from("gym_cameras").delete().eq("id", parsed.data.camera_id).select("id");
      if (error) return NextResponse.json({ error: "camera_delete_failed" }, { status: 400 });
      if (!data?.length) return notAllowed();
      return NextResponse.json({ deleted: parsed.data.camera_id });
    }
    case "create_device": {
      const parsed = deviceSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      const { data: camera } = await supabase.from("gym_cameras").select("id").eq("id", parsed.data.camera_id).eq("gym_id", parsed.data.gym_id).maybeSingle();
      if (!camera) return NextResponse.json({ error: "camera_gym_mismatch" }, { status: 400 });
      const { max_minutes, ...fields } = parsed.data;
      const { data, error } = await supabase.from("gym_devices").insert({ ...fields, ...(max_minutes != null ? { max_minutes } : {}), occupancy: "offline" }).select("id,name,gym_id,camera_id").single();
      if (error?.code === UNDEFINED_COLUMN) return migrationMissing();
      if (error) return NextResponse.json({ error: "device_create_failed" }, { status: 403 });
      return NextResponse.json({ device: data }, { status: 201 });
    }
    case "update_device": {
      const parsed = deviceUpdateSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      const { device_id, ...patch } = parsed.data;
      const { data, error } = await supabase.from("gym_devices").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", device_id).select("id,name,category,zone_polygon,camera_id,gym_id");
      if (error?.code === UNDEFINED_COLUMN) return migrationMissing();
      if (error) return NextResponse.json({ error: "device_update_failed" }, { status: 400 });
      if (!data?.length) return notAllowed();
      return NextResponse.json({ device: data[0] });
    }
    case "delete_device": {
      const parsed = deviceIdSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error);
      const { data, error } = await supabase.from("gym_devices").delete().eq("id", parsed.data.device_id).select("id");
      if (error) return NextResponse.json({ error: "device_delete_failed" }, { status: 400 });
      if (!data?.length) return notAllowed();
      return NextResponse.json({ deleted: parsed.data.device_id });
    }
    default:
      return null;
  }
}
