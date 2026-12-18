import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { appBaseUrl, STRAVA_AUTHORIZE_URL, STRAVA_CONSENT_VERSION, STRAVA_SCOPE, stravaConfig } from "@/lib/strava/config";
import { signState } from "@/lib/strava/crypto";
import { disconnectStrava, syncStravaUser } from "@/lib/strava/sync";

// Strava export for the signed-in member: status, connect (returns the Strava authorization URL), settings,
// export now and disconnect. Tokens never leave the server.
export const runtime = "nodejs";
const NO_STORE = { "Cache-Control": "no-store" };
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), version: z.literal(STRAVA_CONSENT_VERSION), only_me: z.boolean().default(false) }),
  z.object({ action: z.literal("settings"), only_me: z.boolean() }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("disconnect") }),
]);

type StatusRow = { connected: boolean; athlete_id: number; only_me: boolean; consent_version: string; connected_at: string; last_sync_at: string | null; last_error: string | null; exported: number };

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  if (!stravaConfig()) return NextResponse.json({ available: false }, { headers: NO_STORE });
  const { data, error } = await supabase.rpc("strava_connection_status");
  if (error) {
    if (MISSING.has(error.code ?? "")) return NextResponse.json({ available: false }, { headers: NO_STORE });
    console.error("strava status failed", error);
    return NextResponse.json({ error: "strava_failed" }, { status: 500, headers: NO_STORE });
  }
  const row = ((data ?? []) as StatusRow[])[0];
  return NextResponse.json({
    available: true,
    connection: row ? {
      athlete_id: row.athlete_id, only_me: row.only_me, connected_at: row.connected_at, last_sync_at: row.last_sync_at,
      last_error: row.last_error, exported: row.exported, consent_current: row.consent_version === STRAVA_CONSENT_VERSION,
    } : null,
  }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers: NO_STORE });
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  const config = stravaConfig();
  if (!config) return NextResponse.json({ error: "strava_not_configured" }, { status: 503, headers: NO_STORE });
  const body = parsed.data;

  if (body.action === "connect") {
    const state = signState({ user: user.id, consent: body.version, onlyMe: body.only_me }, config.clientSecret);
    const url = new URL(STRAVA_AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: `${appBaseUrl(request)}/api/strava/callback`,
      response_type: "code",
      approval_prompt: "auto",
      scope: STRAVA_SCOPE,
      state,
    }).toString();
    return NextResponse.json({ url: url.toString() }, { headers: NO_STORE });
  }

  const admin = createAdminSupabaseClient();
  try {
    if (body.action === "settings") {
      const { error } = await admin.from("strava_connections").update({ only_me: body.only_me }).eq("user_id", user.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (body.action === "sync") {
      return NextResponse.json(await syncStravaUser(user.id, { admin, config }), { headers: NO_STORE });
    }
    const deleted = await disconnectStrava(user.id, { admin, config });
    return NextResponse.json({ deleted }, { headers: NO_STORE });
  } catch (error) {
    console.error("strava action failed", { action: body.action, message: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: "strava_failed" }, { status: 500, headers: NO_STORE });
  }
}
