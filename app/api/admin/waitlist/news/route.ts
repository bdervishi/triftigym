import { NextResponse } from "next/server";
import { sendMail } from "@/lib/mail";
import { OPERATOR } from "@/lib/legal";
import { waitlistNewsSchema } from "@/lib/schemas/waitlist-news";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { newsMailText, sendOpenWaitlistMails } from "@/lib/waitlist-mails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REASONS: Record<string, string> = {
  news_not_found: "Diese Nachricht ist schon freigegeben. Bitte lade die Seite neu.",
  news_not_tested: "Der Text hat sich seit der Testmail geändert. Schick dir zuerst eine neue Testmail.",
  news_too_soon: "In den letzten 30 Tagen ging schon eine Nachricht raus. Versprochen ist höchstens eine pro Monat.",
  news_no_recipients: "Noch hat niemand seine Adresse bestätigt.",
};
function failed(error: { code?: string; message?: string }) {
  if (error.code === "42501") return NextResponse.json({ error: "Nur Gymora-Admins schreiben der Warteliste." }, { status: 403 });
  if (["42883", "PGRST202"].includes(error.code ?? "")) return NextResponse.json({ error: "Die Nachrichten sind noch nicht eingerichtet. Bitte die Migration 0043 einspielen." }, { status: 503 });
  const reason = REASONS[error.message ?? ""];
  return NextResponse.json({ error: reason ?? "Das hat nicht geklappt. Bitte versuche es noch einmal." }, { status: reason ? 409 : 503 });
}

export async function GET() {
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data, error } = await db.rpc("admin_waitlist_news");
    return error ? failed(error) : NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return failed({}); }
}

/** test: saves the draft and mails it to the admin. release: sends it to everybody confirmed. stop: holds back the rest. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = waitlistNewsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Der Betreff braucht 3 bis 120 Zeichen, der Text 20 bis 5000." }, { status: 400 });
  const input = parsed.data;
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    if (input.action === "test") {
      const { data: id, error } = await db.rpc("admin_save_waitlist_news", { p_subject: input.subject, p_body: input.body });
      if (error) return failed(error);
      const appUrl = process.env.NEXT_PUBLIC_APP_URL;
      const sent = Boolean(user.email && appUrl) && await sendMail({ from: process.env.MEMBER_MAIL_FROM, to: [user.email!], replyTo: OPERATOR.email ?? undefined, subject: `Test: ${input.subject}`, text: newsMailText(input.body, appUrl!, null) });
      if (!sent) return NextResponse.json({ error: "Der Entwurf ist gespeichert, aber die Testmail konnte nicht verschickt werden." }, { status: 502 });
      const marked = await db.rpc("admin_mark_waitlist_news_tested", { p_id: id, p_subject: input.subject, p_body: input.body });
      return marked.error ? failed(marked.error) : NextResponse.json({ ok: true, to: user.email });
    }
    if (input.action === "release") {
      const { data, error } = await db.rpc("admin_release_waitlist_news", { p_id: input.id, p_subject: input.subject, p_body: input.body });
      if (error) return failed(error);
      // The first ones go out now, the timer sends the rest.
      await sendOpenWaitlistMails(undefined, 20);
      return NextResponse.json({ ok: true, recipients: data });
    }
    const { data, error } = await db.rpc("admin_stop_waitlist_news", { p_id: input.id });
    return error ? failed(error) : NextResponse.json({ ok: true, heldBack: data });
  } catch { return failed({}); }
}
