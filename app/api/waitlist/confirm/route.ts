import { NextResponse } from "next/server";
import { waitlistTokenSchema } from "@/lib/schemas/waitlist";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendOpenWaitlistMails } from "@/lib/waitlist-mails";

export const runtime = "nodejs";

/** Confirms the address with the token from the mail. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = waitlistTokenSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dieser Link ist nicht vollständig. Öffne ihn bitte direkt aus der E-Mail." }, { status: 400 });
  try {
    const db = createAdminSupabaseClient();
    const { data, error } = await db.rpc("confirm_waitlist", { p_token: parsed.data.token });
    if (error) throw new Error(error.code);
    if (data === "not_found") return NextResponse.json({ error: "Dieser Link ist abgelaufen oder der Eintrag wurde gelöscht. Trag dich einfach noch einmal ein." }, { status: 404 });
    if (data === "confirmed") await sendOpenWaitlistMails(db);
    return NextResponse.json({ ok: true });
  } catch (failure) {
    console.error("waitlist.confirm_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return NextResponse.json({ error: "Das hat gerade nicht geklappt. Bitte versuche es noch einmal." }, { status: 503 });
  }
}
