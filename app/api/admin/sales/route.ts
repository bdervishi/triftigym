import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const schema = z.object({ open: z.boolean() }).strict();

/** Pauses or resumes the sale of new subscriptions. Running subscriptions are not touched. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Angabe." }, { status: 400 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { error } = await db.rpc("admin_set_sales_open", { p_open: parsed.data.open });
    if (error) return NextResponse.json({ error: error.code === "42501" ? "Nur Gymora-Admins ändern den Verkauf." : "Die Änderung konnte nicht gespeichert werden." }, { status: error.code === "42501" ? 403 : 503 });
    revalidatePath("/");
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Die Änderung konnte nicht gespeichert werden." }, { status: 503 }); }
}
