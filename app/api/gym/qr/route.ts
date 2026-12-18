import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { QR_REFRESH_SECONDS, QR_VALID_SECONDS } from "@/lib/domain/billing";
import { formatShortCode, generateShortCode } from "@/lib/domain/gym-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STAFF_ROLES = ["platform_admin", "gym_owner", "gym_manager"];
const issueSchema = z.object({ locationId: z.guid() }).strict();

async function staff() {
  const db = await createServerSupabaseClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Bitte anmelden." }, { status: 401 }) };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!STAFF_ROLES.includes(profile?.role ?? "")) return { response: NextResponse.json({ error: "Nur Gym-Teams können Check-in-Codes anzeigen." }, { status: 403 }) };
  return { db, user, admin: profile?.role === "platform_admin" };
}

/** Locations the signed-in team member manages (all locations for platform admins). */
export async function GET() {
  try {
    const auth = await staff(); if (auth.response) return auth.response;
    let query = auth.db.from("gym_locations").select("id,name,city,active,gym_id,gyms(name,status)").order("name");
    if (!auth.admin) {
      const [{ data: owned, error: ownedError }, { data: team, error: teamError }] = await Promise.all([
        auth.db.from("gyms").select("id").eq("owner_id", auth.user.id),
        auth.db.from("gym_staff").select("gym_id").eq("user_id", auth.user.id),
      ]);
      if (ownedError || teamError) throw new Error("tenant_query_failed");
      // RLS also shows public locations of other approved gyms; restrict to the user's own gyms.
      query = query.in("gym_id", [...(owned ?? []).map(row => row.id), ...(team ?? []).map(row => row.gym_id)]);
    }
    const { data, error } = await query;
    if (error) throw error;
    const locations = (data ?? []).map(({ gyms, ...location }) => {
      const gym = Array.isArray(gyms) ? gyms[0] : gyms;
      return { ...location, gym_name: gym?.name ?? "Gym", gym_status: gym?.status ?? null };
    });
    return NextResponse.json({ locations }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Standorte konnten nicht geladen werden." }, { status: 503 }); }
}

/** Issues a short-lived check-in code. Only its hash is stored; the plain code exists only in this response. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  try {
    const auth = await staff(); if (auth.response) return auth.response;
    const parsed = issueSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bitte einen Standort wählen." }, { status: 400 });
    const { data: location, error: locationError } = await auth.db.from("gym_locations").select("id,active,gyms(status)").eq("id", parsed.data.locationId).maybeSingle();
    if (locationError) throw locationError;
    const gym = location ? (Array.isArray(location.gyms) ? location.gyms[0] : location.gyms) : null;
    if (!location) return NextResponse.json({ error: "Standort nicht gefunden." }, { status: 404 });
    if (!location.active || gym?.status !== "approved") return NextResponse.json({ error: "Check-ins sind erst möglich, wenn das Gym freigegeben und der Standort aktiv ist." }, { status: 409 });
    const token = randomBytes(32).toString("base64url");
    const validUntil = new Date(Date.now() + QR_VALID_SECONDS * 1000).toISOString();
    const shortCode = generateShortCode();
    let withShortCode = true;
    let { error } = await auth.db.rpc("issue_gym_qr_token", { p_location_id: parsed.data.locationId, p_plain_token: token, p_valid_until: validUntil, p_short_code: shortCode });
    // Before migration 0026 the function has no short code: issue the QR code alone.
    if (error?.code === "PGRST202" || error?.code === "42883") {
      withShortCode = false;
      ({ error } = await auth.db.rpc("issue_gym_qr_token", { p_location_id: parsed.data.locationId, p_plain_token: token, p_valid_until: validUntil }));
    }
    if (error) return NextResponse.json({ error: error.code === "42501" || error.message === "not_authorized" ? "Du verwaltest diesen Standort nicht." : "Code konnte nicht erzeugt werden." }, { status: error.code === "42501" || error.message === "not_authorized" ? 403 : 422 });
    const base = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
    const checkinUrl = `${base}/member/activity?code=${encodeURIComponent(token)}`;
    const svg = await QRCode.toString(checkinUrl, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
    return NextResponse.json({ token, shortCode: withShortCode ? formatShortCode(shortCode) : null, checkinUrl, svg, validUntil, refreshAfterSeconds: QR_REFRESH_SECONDS }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Code konnte nicht erzeugt werden. Bitte erneut versuchen." }, { status: 503 }); }
}
