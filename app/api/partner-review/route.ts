import { NextResponse } from "next/server";
import { z } from "zod";
import { sendOpenPartnerMails } from "@/lib/partner-mails";
import { createServerSupabaseClient } from "@/lib/supabase/server";
const schema = z.object({ id: z.guid(), status: z.enum(["reviewing", "rejected", "accepted"]) });
export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Statusänderung." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
    if (parsed.data.status === "accepted") {
      const { data, error } = await supabase.rpc("approve_partner_application", { p_id: parsed.data.id });
      if (error) return NextResponse.json({ error: "Freigabe nicht möglich. Vollständige Selbstregistrierung und prüfbaren Status sicherstellen." }, { status: 409 });
      await sendOpenPartnerMails();
      return NextResponse.json({ saved: true, gymId: data });
    }
    const { data, error } = await supabase.from("partner_applications").update({ status: parsed.data.status }).eq("id", parsed.data.id).neq("status", "accepted").select("id").single();
    if (error || !data) return NextResponse.json({ error: "Die Bewerbung konnte nicht geändert werden." }, { status: 409 });
    return NextResponse.json({ saved: true });
  } catch { return NextResponse.json({ error: "Datenbank nicht verfügbar." }, { status: 503 }); }
}
