import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { EXERCISE_IDS, POSE_CONSENT_VERSION } from "@/lib/live-floor/pose";

// Member side of the voluntary repetition counting: consent, start and end a set, own history.
// Runs with the member's session; the database functions check consent, gym, camera and ownership.
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("grant_consent"), version: z.literal(POSE_CONSENT_VERSION) }),
  z.object({ action: z.literal("revoke_consent"), delete_history: z.boolean().default(true) }),
  z.object({ action: z.literal("start"), device_id: z.guid(), exercise: z.enum(EXERCISE_IDS) }),
  z.object({ action: z.literal("end"), session_id: z.guid() }),
]);
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const ERRORS: Record<string, number> = { consent_required: 403, camera_offline: 409, device_busy: 409, device_not_found: 404, invalid_exercise: 400, not_authenticated: 401 };
const SESSION_COLUMNS = "id,device_id,device_name,exercise,status,reps,hints,last_hint,last_hint_at,started_at,ended_at";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await supabase.rpc("expire_pose_sessions"); // stale sets read as ended; failures only delay that
  const [consent, sessions] = await Promise.all([
    supabase.from("pose_consents").select("version,granted_at").eq("user_id", user.id).maybeSingle(),
    supabase.from("pose_sessions").select(SESSION_COLUMNS).eq("user_id", user.id).order("started_at", { ascending: false }).limit(20),
  ]);
  if (MISSING.has(consent.error?.code ?? "") || MISSING.has(sessions.error?.code ?? "")) return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });
  if (consent.error || sessions.error) return NextResponse.json({ error: "pose_unavailable" }, { status: 503 });
  const list = sessions.data ?? [];
  return NextResponse.json({
    available: true,
    consent: consent.data && consent.data.version === POSE_CONSENT_VERSION ? consent.data : null,
    active: list.find(session => session.status === "active") ?? null,
    history: list.filter(session => session.status !== "active"),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  const body = parsed.data;
  const call = body.action === "grant_consent" ? supabase.rpc("grant_pose_consent", { p_version: body.version })
    : body.action === "revoke_consent" ? supabase.rpc("revoke_pose_consent", { p_delete_history: body.delete_history })
    : body.action === "start" ? supabase.rpc("start_pose_session", { p_device_id: body.device_id, p_exercise: body.exercise })
    : supabase.rpc("end_pose_session", { p_session_id: body.session_id });
  const { data, error } = await call;
  if (error) {
    if (MISSING.has(error.code ?? "")) return NextResponse.json({ error: "pose_not_installed" }, { status: 503 });
    const status = ERRORS[error.message];
    if (status) return NextResponse.json({ error: error.message }, { status });
    console.error("pose action failed", body.action, error);
    return NextResponse.json({ error: "pose_action_failed" }, { status: 500 });
  }
  if (body.action === "start") return NextResponse.json({ session_id: data }, { status: 201 });
  if (body.action === "end" && !data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
