import { NextResponse } from "next/server";
import { checkoutRequestSchema } from "@/lib/schemas/checkins";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkinFailureMessages } from "@/lib/domain/checkin-messages";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = checkoutRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Zum Beenden bitte den aktuellen QR-Code am Empfang scannen." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an, um auszuchecken." }, { status: 401 });
    const { data, error } = await supabase.rpc("complete_checkin", { p_checkin_id: parsed.data.checkinId, p_qr_token: parsed.data.qrToken });
    if (error) {
      console.error("checkout.process_failed", { code: error.code });
      const reason = checkinFailureMessages[error.message];
      return NextResponse.json({ error: reason ?? "Das Training konnte nicht beendet werden. Bitte erneut versuchen.", reason: reason ? error.message : undefined }, { status: 422 });
    }
    return NextResponse.json(data);
  } catch (error) { console.error("checkout.unexpected_error", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Etwas ist schiefgelaufen. Bitte erneut versuchen." }, { status: 500 }); }
}
