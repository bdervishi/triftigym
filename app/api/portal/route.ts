import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { portalViews, type PortalArea } from "@/lib/portal/views";
import { fetchAll } from "@/lib/portal/fetch-all";

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    const params = new URL(request.url).searchParams;
    const area = params.get("area"); const section = params.get("section") || "overview";
    if (area === "admin" && profile?.role !== "platform_admin" || area === "gym" && !["gym_owner", "gym_manager", "platform_admin"].includes(profile?.role ?? "")) return NextResponse.json({ error: "Kein Zugriff auf diesen Bereich." }, { status: 403 });
    const views = area === "admin" || area === "gym" || area === "member" ? portalViews[area as PortalArea] : null;
    const view = views && Object.hasOwn(views, section) ? views[section] : null;
    if (!view) return NextResponse.json({ error: "Dieser Bereich existiert nicht." }, { status: 404 });
    let gymIds: string[] | null = null;
    if (area === "gym") {
      const { data: owned, error: ownedError } = await supabase.from("gyms").select("id").eq("owner_id", user.id);
      const { data: staff, error: staffError } = await supabase.from("gym_staff").select("gym_id").eq("user_id", user.id);
      if (ownedError || staffError) throw new Error("tenant_query_failed");
      // Platform admins in the gym view see every gym; partners only their own.
      if (profile?.role !== "platform_admin") gymIds = [...new Set([...(owned ?? []).map(row => row.id), ...(staff ?? []).map(row => row.gym_id)])];
    }
    const { data, error } = await fetchAll((from, to) => {
      let query = supabase.from(view.table).select(["id", view.select].join(","));
      if (view.owner) query = query.eq(view.owner, user.id);
      if (area === "member" && section === "gyms") query = query.eq("status", "approved");
      if (gymIds) query = query.in(view.table === "gyms" ? "id" : "gym_id", gymIds);
      return query.order("created_at", { ascending: false }).order("id").range(from, to);
    }, view.limit ?? 200);
    if (error) return NextResponse.json({ error: "Daten konnten nicht geladen werden. Bitte prüfe die Datenbankeinrichtung." }, { status: 503 });
    return NextResponse.json({ title: view.title, rows: data, note: view.note, limit: view.limit ?? 200 }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Die Datenbankverbindung ist noch nicht eingerichtet oder vorübergehend nicht verfügbar." }, { status: 503 }); }
}
