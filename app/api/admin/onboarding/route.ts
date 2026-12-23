import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { gymOnboardingSchema, memberOnboardingSchema } from "@/lib/schemas/onboarding";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Nur Administratoren dürfen Konten und Gyms aufnehmen." }, { status: 403 });
    const kind = new URL(request.url).searchParams.get("kind");
    const body = await request.json().catch(() => null);
    if (kind === "gym") {
      const parsed = gymOnboardingSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Bitte prüfe Name und vollständige Adresse." }, { status: 400 });
      const data = parsed.data;
      const { data: id, error } = await db.rpc("admin_onboard_gym", {
        p_request_id: data.requestId, p_name: data.name, p_address: data.address,
        p_city: data.city, p_postal_code: data.postalCode, p_description: data.description,
      });
      if (error || !id) return NextResponse.json({ error: "Gym konnte nicht gespeichert werden. Bitte erneut versuchen oder Datenbankeinrichtung prüfen." }, { status: 503 });
      return NextResponse.json({ id, message: "Gym und Hauptstandort gespeichert. Status: In Prüfung. Noch nicht öffentlich, noch kein Betreiberzugang zugewiesen." }, { status: 201 });
    }
    if (kind === "member") {
      const parsed = memberOnboardingSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Bitte einen Namen und eine gültige E-Mail-Adresse angeben." }, { status: 400 });
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Mitgliedereinladungen sind noch nicht eingerichtet: Der geheime Supabase-Serverschlüssel fehlt. Es wurde kein Konto angelegt." }, { status: 503 });
      const admin = createAdminSupabaseClient();
      const { data: existing, error: lookupError } = await db.from("profiles").select("id").ilike("email", parsed.data.email.replaceAll("%", "\\%").replaceAll("_", "\\_")).limit(1);
      if (lookupError) return NextResponse.json({ error: "Kontoprüfung fehlgeschlagen." }, { status: 503 });
      if (existing?.length) return NextResponse.json({ error: "Für diese E-Mail-Adresse besteht bereits ein Konto. Ist eine frühere Einladung abgelaufen, kann die Person auf der Anmeldeseite über «Passwort vergessen?» selbst einen neuen Link anfordern." }, { status: 409 });
      const appUrl = process.env.NEXT_PUBLIC_APP_URL;
      if (!appUrl) return NextResponse.json({ error: "Die öffentliche Anwendungsadresse fehlt." }, { status: 503 });
      const { data, error } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
        data: { full_name: parsed.data.fullName },
        redirectTo: new URL("/auth/invite", appUrl).toString(),
      });
      if (error || !data.user) return NextResponse.json({ error: "Einladung konnte nicht bestätigt werden. Prüfe die Kontenliste vor einem erneuten Versuch." }, { status: 502 });
      return NextResponse.json({ id: data.user.id, message: "Mitglied eingeladen. Die Person bestätigt ihre E-Mail und richtet ihren Zugang ein. Es wurde kein kostenpflichtiges Abo aktiviert." }, { status: 201 });
    }
    return NextResponse.json({ error: "Unbekannter Aufnahmevorgang." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Aufnahme konnte nicht bestätigt werden. Bitte Verbindung und Kontenliste prüfen." }, { status: 503 });
  }
}
