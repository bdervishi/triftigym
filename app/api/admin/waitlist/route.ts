import { NextResponse } from "next/server";
import { z } from "zod";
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
    const [entries, uses, visits, open] = await Promise.all([
      fetchAll((from, to) => db.from("waitlist_entries").select("id,email,postal_code,wish,source,created_at,confirmed_at").order("created_at", { ascending: false }).order("id").range(from, to), 5000),
      fetchAll((from, to) => db.from("calculator_uses").select("day,source,uses").order("day", { ascending: false }).order("source").range(from, to), 5000),
      fetchAll((from, to) => db.from("waitlist_visits").select("day,source,visits").order("day", { ascending: false }).order("source").range(from, to), 5000),
      salesOpen(db),
    ]);
    const failure = (entries.error ?? uses.error) as { code?: string } | null;
    if (failure) return NextResponse.json({ error: ["42P01", "PGRST205"].includes(failure.code ?? "") ? "Die Warteliste ist noch nicht eingerichtet. Bitte die Migration 0042 einspielen." : "Die Warteliste konnte nicht geladen werden." }, { status: 503 });
    return NextResponse.json({ entries: entries.data, calculatorUses: uses.data, /* null before migration 0045 */ visits: visits.error ? null : visits.data, salesOpen: open }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Die Warteliste konnte nicht geladen werden." }, { status: 503 }); }
}

const deleteSchema = z.object({ id: z.guid() }).strict();

/** Removes one entry for good, for example when somebody asks for it by e-mail. */
export async function DELETE(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Angabe." }, { status: 400 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { error } = await db.rpc("admin_delete_waitlist_entry", { p_id: parsed.data.id });
    if (error?.code === "42501") return NextResponse.json({ error: "Nur Gymora-Admins löschen Einträge." }, { status: 403 });
    if (error) return NextResponse.json({ error: ["42883", "PGRST202"].includes(error.code) ? "Das Löschen ist noch nicht eingerichtet. Bitte die Migration 0045 einspielen." : "Der Eintrag konnte nicht gelöscht werden." }, { status: 503 });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Der Eintrag konnte nicht gelöscht werden." }, { status: 503 }); }
}
