import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const schema = z.object({ id: z.guid() }).strict();

/** Closes a review case. The database function checks for the administrator (migration 0041). */
export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Prüffall." }, { status: 400 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { error } = await db.rpc("admin_close_review_case", { p_id: parsed.data.id });
    if (error?.code === "42501") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
    if (error?.code === "P0002") return NextResponse.json({ error: "Dieser Prüffall besteht nicht mehr." }, { status: 404 });
    if (error && ["42883", "PGRST202"].includes(error.code ?? "")) return NextResponse.json({ error: "Dafür fehlt noch die Datenbank-Migration 0041." }, { status: 503 });
    if (error) return NextResponse.json({ error: "Der Fall konnte nicht geschlossen werden." }, { status: 503 });
    return NextResponse.json({ saved: true });
  } catch { return NextResponse.json({ error: "Datenbank vorübergehend nicht erreichbar." }, { status: 503 }); }
}
