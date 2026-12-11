import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
const schema = z.object({ fullName: z.string().trim().min(2).max(120), locale: z.enum(["de", "en", "fr", "it"]) });
export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte prüfe Name und Sprache." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const { data, error } = await supabase.from("profiles").update({ full_name: parsed.data.fullName, locale: parsed.data.locale }).eq("id", user.id).select("id").single();
    if (error || !data) return NextResponse.json({ error: "Profil konnte nicht gespeichert werden." }, { status: 422 });
    return NextResponse.json({ saved: true });
  } catch { return NextResponse.json({ error: "Datenbank nicht verfügbar." }, { status: 503 }); }
}
