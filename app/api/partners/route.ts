import { NextResponse } from "next/server";
import { partnerApplicationSchema } from "@/lib/schemas/partners";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return NextResponse.json({ error: "Diese Anfrage ist nicht zulässig." }, { status: 403 });
  if (process.env.PARTNER_APPLICATIONS_ENABLED !== "true" || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.json({ error: "Bewerbungen sind noch nicht freigeschaltet. Es wurden keine Daten gespeichert." }, { status: 503 });
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: "Bitte fülle das Formular aus." }, { status: 400 });
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; length += value.length; if (length > 8192) { await reader.cancel(); return NextResponse.json({ error: "Die Anfrage ist zu gross." }, { status: 413 }); } chunks.push(value); }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 }); }
  const parsed = partnerApplicationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Bitte prüfe die Pflichtfelder und bestätige den Datenschutzhinweis." }, { status: 400 });
  const value = parsed.data;
  try {
    const { data, error } = await createAdminSupabaseClient().from("partner_applications").insert({ gym_name: value.gymName, contact_name: value.contactName, email: value.email, phone: value.phone, city: value.city, gym_type: value.gymType, message: value.message, consent_version: "2026-09-draft" }).select("id").single();
    if (error?.code === "23505") return NextResponse.json({ error: "Für diese E-Mail liegt bereits eine Bewerbung vor." }, { status: 409 });
    if (error || !data) return NextResponse.json({ error: "Die Bewerbung konnte nicht gespeichert werden. Bitte versuche es später erneut." }, { status: 503 });
    return NextResponse.json({ reference: data.id }, { status: 201 });
  } catch { return NextResponse.json({ error: "Der Service ist gerade nicht verfügbar. Es wurde keine Bestätigung erteilt." }, { status: 503 }); }
}
