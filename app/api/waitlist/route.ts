import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { WAITLIST_CONSENT_VERSION } from "@/lib/domain/waitlist-consent";
import { joinWaitlistSchema } from "@/lib/schemas/waitlist";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendOpenWaitlistMails } from "@/lib/waitlist-mails";

export const runtime = "nodejs";

/** Keyed and different every day, so an address cannot be recognised again later. */
function connectionHash(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`${new Date().toISOString().slice(0, 10)}|${ip}`).digest("hex");
}

/** Puts an address on the waiting list. The answer is the same whether the address is already known or not. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = joinWaitlistSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return NextResponse.json({ error: field === "email" ? "Bitte prüfe deine E-Mail-Adresse." : field === "postalCode" ? "Bitte gib eine Schweizer Postleitzahl mit vier Ziffern ein." : field === "consent" ? "Ohne deine Einwilligung dürfen wir dir nicht schreiben." : "Bitte prüfe deine Angaben." }, { status: 400 });
  }
  const { email, postalCode, wish, source, website } = parsed.data;
  if (website) return NextResponse.json({ ok: true }, { status: 201 });
  try {
    const db = createAdminSupabaseClient();
    const { data, error } = await db.rpc("join_waitlist", { p_email: email, p_postal_code: postalCode, p_wish: wish || null, p_source: source, p_consent_version: WAITLIST_CONSENT_VERSION, p_ip_hash: connectionHash(request) });
    if (error) {
      console.error("waitlist.join_failed", { code: error.code });
      return NextResponse.json({ error: "Der Eintrag hat nicht geklappt. Bitte versuche es in ein paar Minuten noch einmal." }, { status: 503 });
    }
    if (data === "too_many") return NextResponse.json({ error: "Gerade kommen sehr viele Einträge. Bitte versuche es in einer Stunde noch einmal." }, { status: 429 });
    await sendOpenWaitlistMails(db);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (failure) {
    console.error("waitlist.join_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return NextResponse.json({ error: "Der Eintrag hat nicht geklappt. Bitte versuche es in ein paar Minuten noch einmal." }, { status: 503 });
  }
}
