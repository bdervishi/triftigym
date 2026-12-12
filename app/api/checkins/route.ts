import { NextResponse } from "next/server";
import { checkinRequestSchema } from "@/lib/schemas/checkins";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Reasons raised by process_checkin that the member can act on. */
const checkinFailureMessages: Record<string, string> = {
  qr_not_valid: "Dieser Code ist ungültig oder abgelaufen. Bitte den aktuellen QR-Code am Empfang scannen.",
  invalid_qr_token: "Dieser Code ist ungültig. Bitte den QR-Code am Empfang scannen.",
  membership_not_active: "Du hast keine aktive Mitgliedschaft. Schliesse zuerst unter „Home“ ein Abo ab.",
};

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const parsed = checkinRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Bitte den QR-Code deines Gyms scannen." }, { status: 400 });


  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an, um einzuchecken." }, { status: 401 });
    const { data, error } = await supabase.rpc("process_checkin", { p_qr_token: parsed.data.qrToken, p_idempotency_key: parsed.data.idempotencyKey, p_device_latitude: parsed.data.deviceLatitude ?? null, p_device_longitude: parsed.data.deviceLongitude ?? null });
    if (error) {
      console.error("checkin.process_failed", { code: error.code });
      const reason = checkinFailureMessages[error.message];
      return NextResponse.json({ error: reason ?? "Der Check-in konnte nicht bestätigt werden. Bitte erneut versuchen.", reason: reason ? error.message : undefined }, { status: 422 });
    }
    return NextResponse.json(data, { status: 201 });
  } catch (error) { console.error("checkin.unexpected_error", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 }); }
}
