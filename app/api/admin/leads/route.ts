import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createLeadSchema, updateLeadSchema } from "@/lib/schemas/leads";

export const dynamic = "force-dynamic";
const columns = "id,name,city,contact_name,email,phone,website,source,source_url,status,next_follow_up,notes,last_contacted_at,created_at,updated_at";
async function admin() {
  const db = await createServerSupabaseClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Bitte anmelden." }, { status: 401 }) };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "platform_admin") return { response: NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 }) };
  return { db, user };
}
function dbError(code?: string) {
  if (code === "23505") return NextResponse.json({ error: "Dieses Fitnesscenter ist in diesem Ort bereits erfasst. Bitte den bestehenden Lead öffnen." }, { status: 409 });
  if (code === "42P01" || code === "PGRST205") return NextResponse.json({ error: "Die Lead-Datenbank ist noch nicht eingerichtet. Bitte die Akquise-Migration einspielen." }, { status: 503 });
  return NextResponse.json({ error: "Die Leads konnten nicht gespeichert oder geladen werden. Bitte erneut versuchen." }, { status: 503 });
}
function normalize(row: Record<string, unknown>) { return { ...row, next_follow_up: row.next_follow_up || "" }; }
export async function GET(request: Request) {
  try {
    const auth = await admin(); if (auth.response) return auth.response;
    const raw = new URL(request.url).searchParams.get("page") ?? "0";
    if (!/^\d{1,6}$/.test(raw)) return NextResponse.json({ error: "Ungültige Seite." }, { status: 400 });
    const page = Number(raw);
    const { data, error, count } = await auth.db.from("acquisition_leads").select(columns, { count: "exact" }).order("created_at", { ascending: false }).order("id").range(page * 100, page * 100 + 99);
    if (error) return dbError(error.code);
    return NextResponse.json({ leads: (data ?? []).map(normalize), total: count ?? 0 }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return dbError(); }
}
async function save(request: Request, update: boolean) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  try {
    const auth = await admin(); if (auth.response) return auth.response;
    const body: unknown = await request.json().catch(() => null);
    const parsed = (update ? updateLeadSchema : createLeadSchema).safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Bitte Name, Ort, E-Mail, Links und Wiedervorlage prüfen." }, { status: 400 });
    const { id, expected_updated_at, mark_contacted, ...fields } = parsed.data as typeof parsed.data & { id?: string; expected_updated_at?: string; mark_contacted?: boolean };
    const values = { ...fields, email: fields.email.toLowerCase(), next_follow_up: fields.next_follow_up || null };
    const query = update
      ? auth.db.from("acquisition_leads").update({ ...values, ...(mark_contacted ? { last_contacted_at: new Date().toISOString() } : {}) }).eq("id", id!).eq("updated_at", expected_updated_at!)
      : auth.db.from("acquisition_leads").insert({ ...values, created_by: auth.user.id });
    const { data, error } = await query.select(columns).maybeSingle();
    if (error) return dbError(error.code);
    if (!data) return NextResponse.json({ error: "Dieser Lead wurde inzwischen geändert. Bitte neu laden und deine Änderung erneut prüfen." }, { status: 409 });
    return NextResponse.json({ lead: normalize(data) }, { status: update ? 200 : 201 });
  } catch { return dbError(); }
}
export async function POST(request: Request) { return save(request, false); }
export async function PATCH(request: Request) { return save(request, true); }
