import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
type View = { table: string; columns: string[]; title: string; owner?: string; note?: string };
const member: Record<string, View> = {
  overview: { table: "memberships", columns: ["status", "current_period_start", "current_period_end"], title: "Deine Mitgliedschaft", owner: "user_id" },
  gyms: { table: "gyms", columns: ["name", "city", "address", "description"], title: "Gyms entdecken" },
  activity: { table: "checkins", columns: ["checked_in_at", "checked_out_at", "status", "duration_minutes"], title: "Deine Trainings", owner: "user_id" },
  rewards: { table: "rewards", columns: ["reward_date", "amount", "currency", "status"], title: "Deine Rewards", owner: "user_id", note: "Pending = vorgemerkt. Available = freigegeben. Held = in Prüfung." },
  profile: { table: "profiles", columns: ["full_name", "email", "locale"], title: "Dein Profil", owner: "id" },
};
const gym: Record<string, View> = {
  overview: { table: "gyms", columns: ["name", "city", "status"], title: "Deine Standorte" },
  profile: { table: "gyms", columns: ["name", "city", "address", "description", "status"], title: "Gym-Profil" },
  checkins: { table: "checkins", columns: ["gym_id", "checked_in_at", "checked_out_at", "status"], title: "Check-ins" },
  members: { table: "checkins", columns: ["user_id", "gym_id", "checked_in_at", "status"], title: "Mitgliederbesuche", note: "Nur Besuche an deinen verwalteten Standorten, keine fremden Kontaktdaten." },
  revenue: { table: "gym_payouts", columns: ["period_start", "period_end", "gross_member_revenue", "rewards_amount", "platform_fee", "amount"], title: "Abrechnungen" },
  payouts: { table: "gym_payouts", columns: ["period_start", "amount", "currency", "status"], title: "Auszahlungen", note: "Auszahlungen werden erst nach Stripe-Connect-Einrichtung und Betreiberfreigabe ausgeführt." },
  settings: { table: "gym_staff", columns: ["gym_id", "user_id", "role"], title: "Teamzugänge" },
};
const admin: Record<string, View> = {
  overview: { table: "partner_applications", columns: ["gym_name", "city", "status", "created_at"], title: "Neue Partnerbewerbungen" },
  applications: { table: "partner_applications", columns: ["gym_name", "contact_name", "email", "phone", "city", "status"], title: "Partnerbewerbungen" },
  gyms: { table: "gyms", columns: ["name", "city", "status"], title: "Partner-Gyms" },
  members: { table: "profiles", columns: ["full_name", "email", "role"], title: "Konten" },
  memberships: { table: "membership_plans", columns: ["name", "price", "currency", "reward_per_visit", "max_reward", "minimum_session_minutes", "max_daily_reward", "active", "stripe_price_id", "updated_at"], title: "Mitgliedschaftstarife" },
  rewards: { table: "rewards", columns: ["user_id", "reward_date", "amount", "currency", "status"], title: "Rewards" },
  payments: { table: "stripe_events", columns: ["event_id", "type", "status", "processed_at"], title: "Zahlungsereignisse" },
  payouts: { table: "gym_payouts", columns: ["gym_id", "period_start", "amount", "currency", "status"], title: "Gym-Auszahlungen" },
  fraud: { table: "fraud_events", columns: ["type", "severity", "status", "created_at"], title: "Prüffälle" },
  analytics: { table: "checkins", columns: ["gym_id", "checked_in_at", "status", "duration_minutes"], title: "Trainingsdaten", note: "Aktuelle Quelldaten. Aggregierte Analytics sind noch nicht implementiert." },
  settings: { table: "audit_logs", columns: ["action", "entity_type", "created_at"], title: "Systemprotokoll", note: "Infrastruktur-Konfiguration wird serverseitig verwaltet." },
};
export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    const params = new URL(request.url).searchParams;
    const area = params.get("area"); const section = params.get("section") || "overview";
    if (area === "admin" && profile?.role !== "platform_admin" || area === "gym" && !["gym_owner", "gym_manager", "platform_admin"].includes(profile?.role ?? "")) return NextResponse.json({ error: "Kein Zugriff auf diesen Bereich." }, { status: 403 });
    const views = area === "admin" ? admin : area === "gym" ? gym : area === "member" ? member : null;
    const view = views && Object.hasOwn(views, section) ? views[section] : null;
    if (!view) return NextResponse.json({ error: "Dieser Bereich existiert nicht." }, { status: 404 });
    let query = supabase.from(view.table).select(["id", ...view.columns].join(",")).order("created_at", { ascending: false }).limit(100);
    if (view.owner) query = query.eq(view.owner, user.id);
    if (area === "member" && section === "gyms") query = query.eq("status", "approved");
    if (area === "gym" && view.table === "gyms") {
      const { data: owned, error: ownedError } = await supabase.from("gyms").select("id").eq("owner_id", user.id);
      const { data: staff, error: staffError } = await supabase.from("gym_staff").select("gym_id").eq("user_id", user.id);
      if (ownedError || staffError) throw new Error("tenant_query_failed");
      query = query.in("id", [...(owned ?? []).map(row => row.id), ...(staff ?? []).map(row => row.gym_id)]);
    }
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "Daten konnten nicht geladen werden. Bitte prüfe die Datenbankeinrichtung." }, { status: 503 });
    return NextResponse.json({ title: view.title, columns: view.columns, rows: data, note: view.note }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Die Datenbankverbindung ist noch nicht eingerichtet oder vorübergehend nicht verfügbar." }, { status: 503 }); }
}
