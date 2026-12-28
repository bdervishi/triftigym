import { NextResponse } from "next/server";
import { fetchAll } from "@/lib/portal/fetch-all";
import { salesOpen } from "@/lib/sales";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The waiting list for admins. Row level security limits both tables to platform admins as well. */
export async function GET() {
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data: profile, error: profileError } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (profileError) return NextResponse.json({ error: "Die Warteliste konnte nicht geladen werden." }, { status: 503 });
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
    const [entries, uses, open] = await Promise.all([
      fetchAll((from, to) => db.from("waitlist_entries").select("id,email,postal_code,wish,source,created_at,confirmed_at").order("created_at", { ascending: false }).order("id").range(from, to), 5000),
      fetchAll((from, to) => db.from("calculator_uses").select("day,source,uses").order("day", { ascending: false }).order("source").range(from, to), 5000),
      salesOpen(db),
    ]);
    const failure = (entries.error ?? uses.error) as { code?: string } | null;
    if (failure) return NextResponse.json({ error: ["42P01", "PGRST205"].includes(failure.code ?? "") ? "Die Warteliste ist noch nicht eingerichtet. Bitte die Migration 0042 einspielen." : "Die Warteliste konnte nicht geladen werden." }, { status: 503 });
    return NextResponse.json({ entries: entries.data, calculatorUses: uses.data, salesOpen: open }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Die Warteliste konnte nicht geladen werden." }, { status: 503 }); }
}
