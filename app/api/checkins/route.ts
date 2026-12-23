import { NextResponse } from "next/server";
import { checkinRequestSchema } from "@/lib/schemas/checkins";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkinFailureMessages } from "@/lib/domain/checkin-messages";

export const runtime = "nodejs";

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
    // A wrong short code is returned, not raised, so the database keeps the attempt for its limit.
    if (data && typeof data === "object" && "error" in data) {
      const reason = checkinFailureMessages[String(data.error)];
      return NextResponse.json({ error: reason ?? "Der Check-in konnte nicht bestätigt werden. Bitte erneut versuchen.", reason: reason ? data.error : undefined }, { status: 422 });
    }
    return NextResponse.json(data, { status: 201 });
  } catch (error) { console.error("checkin.unexpected_error", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Etwas ist schiefgelaufen. Bitte erneut versuchen." }, { status: 500 }); }
}
