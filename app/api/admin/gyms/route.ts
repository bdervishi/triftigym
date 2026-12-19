import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const STATUS = { approve: "approved", reject: "rejected", suspend: "suspended", reactivate: "approved", review: "under_review" } as const;
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["approve", "reject", "suspend", "reactivate", "review"]), gymId: z.guid(), reason: z.string().trim().max(500).optional() }).strict(),
  z.object({ action: z.literal("assign_owner"), gymId: z.guid(), email: z.email().max(254) }).strict(),
]);
const messages: Record<string, [number, string]> = {
  "42501": [403, "Nur Gymora-Admins verwalten Studios."],
  P0002: [404, "Studio oder Konto nicht gefunden. Das Konto muss sich zuerst registrieren."],
  "22023": [400, "Bitte gib einen Grund an (mindestens 3 Zeichen)."],
};
const raised: Record<string, string> = {
  status_change_not_allowed: "Dieser Statuswechsel ist nicht möglich. Abgelehnte Studios bleiben abgelehnt; gesperrt werden nur freigegebene.",
  location_required: "Vor der Freigabe braucht das Studio einen aktiven Standort. Der Inhaber legt ihn mit dem Studio-Profil an.",
  role_not_supported: "Admin-Konten können nicht Studio-Inhaber werden. Bitte ein eigenes Konto verwenden.",
};

/** Admin actions on a gym: change its status (with a reason for suspending or rejecting) or assign its owner. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte prüfe die Angaben." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const body = parsed.data;
    const { data, error } = body.action === "assign_owner"
      ? await supabase.rpc("admin_assign_gym_owner", { p_gym_id: body.gymId, p_email: body.email })
      : await supabase.rpc("admin_set_gym_status", { p_gym_id: body.gymId, p_status: STATUS[body.action], p_reason: body.reason ?? null });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ error: "Diese Aktion wird nach dem Einspielen von Migration 0028 verfügbar." }, { status: 503 });
      if (error.code === "P0001" && raised[error.message]) return NextResponse.json({ error: raised[error.message] }, { status: 409 });
      const [status, message] = messages[error.code ?? ""] ?? [503, "Die Änderung konnte nicht gespeichert werden."];
      return NextResponse.json({ error: message }, { status });
    }
    return NextResponse.json({ ok: true, result: data });
  } catch { return NextResponse.json({ error: "Die Änderung konnte nicht gespeichert werden." }, { status: 503 }); }
}
