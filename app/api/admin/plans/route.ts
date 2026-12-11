import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { planSchema } from "@/lib/schemas/plans";
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
    const parsed = planSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bitte Tarifwerte prüfen: Reward pro Besuch ≤ Monatslimit ≤ Preis; Mindestdauer mindestens eine Minute." }, { status: 400 });
    const p = parsed.data;
    const { data, error } = await db.rpc("admin_save_plan", { p_id: p.id, p_name: p.name, p_price: p.price, p_reward: p.rewardPerVisit, p_max_reward: p.maxReward, p_minutes: p.minimumSessionMinutes, p_currency: p.currency, p_active: p.active, p_expected_updated_at: p.expectedUpdatedAt });
    if (error) return NextResponse.json({ error: error.code === "40001" ? "Der Tarif wurde zwischenzeitlich geändert. Bitte neu laden." : error.code === "22023" ? "Änderung nicht zulässig. Bestehende Währungen und verknüpfte Stripe-Preise können hier nicht umgestellt werden." : "Tarif konnte nicht gespeichert werden." }, { status: error.code === "40001" ? 409 : 422 });
    return NextResponse.json({ id: data, saved: true });
  } catch { return NextResponse.json({ error: "Datenbank vorübergehend nicht erreichbar." }, { status: 503 }); }
}
