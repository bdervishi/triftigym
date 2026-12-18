import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { HEALTH_EXPORT_CONSENT_VERSION } from "@/lib/health-export";

// Member consent for the training export to Apple Health and Health Connect: status, grant, revoke.
// Runs with the member's session; the database functions only ever touch the caller's own row.
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("grant_consent"), version: z.literal(HEALTH_EXPORT_CONSENT_VERSION) }),
  z.object({ action: z.literal("revoke_consent") }),
]);
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const consent = await supabase.from("health_export_consents").select("version,granted_at").eq("user_id", user.id).maybeSingle();
  if (MISSING.has(consent.error?.code ?? "")) return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });
  if (consent.error) return NextResponse.json({ error: "health_export_unavailable" }, { status: 503 });
  const current = consent.data && consent.data.version === HEALTH_EXPORT_CONSENT_VERSION ? consent.data : null;
  // account: the member's own id, so the app keeps a separate export position per account on a shared phone.
  return NextResponse.json({ available: true, consent: current, account: user.id }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  const body = parsed.data;
  const { data, error } = body.action === "grant_consent"
    ? await supabase.rpc("grant_health_export_consent", { p_version: body.version })
    : await supabase.rpc("revoke_health_export_consent");
  if (error) {
    if (MISSING.has(error.code ?? "")) return NextResponse.json({ error: "health_export_not_installed" }, { status: 503 });
    if (error.message === "not_authenticated") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    console.error("health export consent failed", body.action, error);
    return NextResponse.json({ error: "health_export_failed" }, { status: 500 });
  }
  return NextResponse.json(body.action === "grant_consent" ? { ok: true, granted_at: data } : { ok: true });
}
