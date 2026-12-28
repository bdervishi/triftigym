import { OPERATOR } from "@/lib/legal";
import { sendMail } from "@/lib/mail";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type WaitlistMail = { id: string; email: string; token: string } & ({ kind: "confirm" | "welcome" } | { kind: "news"; subject: string; body: string });
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> };

/** A message to the list. Who we are, why it arrives and how to leave are always added; null shows a test without a real link. */
export function newsMailText(body: string, appUrl: string, token: string | null) {
  return [body.trim(), "", "--", ["Gymora", OPERATOR.name, OPERATOR.address].filter(Boolean).join(", "),
    "Du bekommst diese E-Mail, weil du dich auf der Warteliste eingetragen hast.",
    `Abmelden: ${token ? `${appUrl.replace(/\/+$/, "")}/warteliste/abmelden?token=${token}` : "[Hier steht für jede Person ihr eigener Abmeldelink]"}`,
  ].join("\n");
}

/** Subject and text in the member's tone (Du). The first mail only asks for the confirmation, it does not advertise. */
export function waitlistMailText(mail: WaitlistMail, appUrl: string) {
  if (mail.kind === "news") return { subject: mail.subject, text: newsMailText(mail.body, appUrl, mail.token) };
  const base = appUrl.replace(/\/+$/, "");
  const sender = ["", "Gymora", ...[OPERATOR.name, OPERATOR.address].filter(Boolean) as string[]];
  return mail.kind === "confirm"
    ? { subject: "Bitte bestätige deinen Platz auf der Warteliste", text: [
      "Hallo", "",
      "mit dieser Adresse wurde ein Platz auf der Warteliste von Gymora angefragt. Bestätige ihn mit diesem Link:", "",
      `${base}/warteliste/bestaetigen?token=${mail.token}`, "",
      "Warst du das nicht? Dann musst du nichts tun. Ohne Bestätigung schreiben wir dir nicht und löschen die Adresse nach 14 Tagen.",
      ...sender,
    ].join("\n") }
    : { subject: "Du bist auf der Warteliste", text: [
      "Hallo", "",
      "danke, dein Platz auf der Warteliste ist bestätigt. Noch ist kein Studio dabei. Wir schreiben dir, wenn das erste in Zürich startet, und sonst höchstens einmal im Monat.", "",
      "Kennst du jemanden, der auch gern trainiert? Je mehr Leute dasselbe Studio wünschen, desto eher können wir dort anklopfen. Diesen Link kannst du weitergeben:", "",
      `${base}/warteliste?von=empfehlung`, "",
      `Abmelden kannst du dich jederzeit: ${base}/warteliste/abmelden?token=${mail.token}`,
      ...sender,
    ].join("\n") };
}

/** Sends open mails of the waiting list (migration 0042). Never throws: a mail problem must not lose an entry. */
export async function sendOpenWaitlistMails(client?: Rpc, limit = 10) {
  const from = process.env.MEMBER_MAIL_FROM;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  let sent = 0, failed = 0;
  if (!process.env.BREVO_API_KEY || !from || !appUrl) return { sent, failed };
  try {
    const db = client ?? createAdminSupabaseClient();
    const { data, error } = await db.rpc("claim_waitlist_mails", { p_limit: limit });
    if (error) {
      if (["42883", "PGRST202"].includes(error.code ?? "")) return { sent, failed }; // before the migration
      console.error("waitlist_mail.claim_failed", { code: error.code });
      return { sent, failed: 1 };
    }
    await Promise.all(((data ?? []) as WaitlistMail[]).map(async mail => {
      if (!await sendMail({ from, to: [mail.email], replyTo: OPERATOR.email ?? undefined, ...waitlistMailText(mail, appUrl), idempotencyKey: mail.id })) { failed += 1; return; }
      sent += 1;
      const marked = await db.rpc("mark_waitlist_mail_sent", { p_id: mail.id });
      if (marked.error) console.error("waitlist_mail.mark_failed", { code: marked.error.code });
    }));
  } catch (failure) { failed += 1; console.error("waitlist_mail.failed", { message: failure instanceof Error ? failure.message : "unknown" }); }
  return { sent, failed };
}
