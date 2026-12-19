import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { gymProfileSchema, openingHoursFor } from "@/lib/domain/gym-profile";

const noStore = { "Cache-Control": "private, no-store" };
const missing = (code?: string) => code === "42703" || code === "PGRST202" || code === "42883";
const GYM_COLUMNS = "id,name,status,description,address,postal_code,city,owner_id";
type GymRow = { id: string; name: string; status: string; description: string | null; address: string | null; postal_code: string | null; city: string | null; owner_id: string | null; phone?: string | null; website?: string | null; gym_locations?: Array<{ id: string; opening_hours: Record<string, string> | null; created_at: string }> };

/** The studios this account manages, with the main location's opening hours and whether the profile may be edited. */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers: noStore });
    const [{ data: owned }, { data: staff }, { data: profile }] = await Promise.all([
      supabase.from("gyms").select("id").eq("owner_id", user.id),
      supabase.from("gym_staff").select("gym_id,role").eq("user_id", user.id),
      supabase.from("profiles").select("role").eq("id", user.id).single(),
    ]);
    const admin = profile?.role === "platform_admin";
    const ownerOf = new Set([...(owned ?? []).map(row => row.id as string), ...(staff ?? []).filter(row => row.role === "gym_owner").map(row => row.gym_id as string)]);
    const ids = [...new Set([...(owned ?? []).map(row => row.id as string), ...(staff ?? []).map(row => row.gym_id as string)])];
    if (!admin && !ids.length) return NextResponse.json({ gyms: [], ready: true }, { headers: noStore });
    const read = (columns: string) => {
      let query = supabase.from("gyms").select(`${columns},gym_locations(id,opening_hours,created_at)`).order("name").limit(50);
      if (!admin) query = query.in("id", ids);
      return query;
    };
    let result = await read(`${GYM_COLUMNS},phone,website`);
    // Before migration 0028 the phone and website columns do not exist: show the profile read-only.
    const ready = !missing(result.error?.code);
    if (!ready) result = await read(GYM_COLUMNS);
    if (result.error) return NextResponse.json({ error: "Studio-Profil konnte nicht geladen werden." }, { status: 503, headers: noStore });
    const gyms = ((result.data ?? []) as unknown as GymRow[]).map(gym => {
      const main = [...(gym.gym_locations ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      return { id: gym.id, name: gym.name, status: gym.status, description: gym.description ?? "", address: gym.address ?? "", postalCode: gym.postal_code ?? "", city: gym.city ?? "",
        phone: gym.phone ?? "", website: gym.website ?? "", openingHours: main?.opening_hours ?? {}, canEdit: ready && gym.status !== "rejected" && (admin || ownerOf.has(gym.id) || gym.owner_id === user.id) };
    });
    return NextResponse.json({ gyms, ready }, { headers: noStore });
  } catch { return NextResponse.json({ error: "Studio-Profil konnte nicht geladen werden." }, { status: 503, headers: noStore }); }
}

const errors: Record<string, [number, string]> = {
  "42501": [403, "Das Studio-Profil bearbeiten nur Inhaber und Gymora-Admins."],
  P0002: [404, "Studio nicht gefunden."],
  "22023": [400, "Bitte prüfe die Angaben."],
};

export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = gymProfileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Bitte prüfe die Angaben." }, { status: 400 });
  const hours = openingHoursFor(parsed.data.openingHours);
  if ("invalidDay" in hours) return NextResponse.json({ error: `Öffnungszeiten am ${hours.invalidDay}: bitte z. B. „06:00-22:00“ oder „08:00-12:00, 14:00-18:00“ eingeben, leer für geschlossen.` }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const { gymId, postalCode, openingHours: _ignored, ...rest } = parsed.data;
    const { error } = await supabase.rpc("update_gym_profile", { p_gym_id: gymId, p_profile: { ...rest, postal_code: postalCode, opening_hours: hours.hours } });
    if (error) {
      if (missing(error.code)) return NextResponse.json({ error: "Das Bearbeiten wird nach dem Einspielen von Migration 0028 verfügbar." }, { status: 503 });
      const [status, message] = errors[error.code ?? ""] ?? [503, "Das Profil konnte nicht gespeichert werden. Bitte versuche es erneut."];
      return NextResponse.json({ error: message }, { status });
    }
    return NextResponse.json({ saved: true, openingHours: hours.hours }, { headers: noStore });
  } catch { return NextResponse.json({ error: "Das Profil konnte nicht gespeichert werden. Bitte versuche es erneut." }, { status: 503 }); }
}
