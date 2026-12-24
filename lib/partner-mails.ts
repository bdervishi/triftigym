import { OPERATOR } from "@/lib/legal";
import { sendMail } from "@/lib/mail";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type PartnerMail = { id: string; kind: "team" | "received" | "approved"; email: string; contact: string; gym: string; city: string; phone: string };
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> };

/** Entered by the applicant: one line, so it can neither break the subject nor imitate further text. */
const line = (value: string) => value.replace(/\s+/g, " ").trim();

/** Subject and text; studios are addressed with Sie. */
export function partnerMailText(mail: PartnerMail, appUrl: string) {
  const base = appUrl.replace(/\/+$/, "");
  const gym = line(mail.gym);
  const greeting = [`Guten Tag ${line(mail.contact)}`, ""];
  const closing = ["", "Freundliche Grüsse", "Gymora"];
  const content = {
    team: { subject: `Neue Studio-Bewerbung: ${gym}, ${line(mail.city)}`, lines: [
      "Ein Studio hat sich beworben.", "",
      `Studio: ${gym}`, `Ort: ${line(mail.city)}`, `Kontakt: ${line(mail.contact)}`, `Telefon: ${line(mail.phone)}`, `E-Mail: ${line(mail.email)}`, "",
      `Prüfen und freigeben: ${base}/admin/applications`,
      "Antworten auf diese E-Mail gehen direkt an das Studio.",
    ] },
    received: { subject: "Ihre Bewerbung bei Gymora ist eingegangen", lines: [
      ...greeting,
      `vielen Dank für Ihr Interesse. Wir haben die Bewerbung für «${gym}» erhalten und prüfen sie persönlich.`, "",
      `Den Stand sehen Sie jederzeit hier: ${base}/partners/onboarding`, "",
      "Haben Sie Fragen oder möchten Sie etwas ergänzen? Antworten Sie einfach auf diese E-Mail.",
      ...closing,
    ] },
    approved: { subject: `«${gym}» ist bei Gymora freigegeben`, lines: [
      ...greeting,
      `willkommen bei Gymora: «${gym}» ist freigegeben, und Ihr Studio-Portal ist offen.`, "",
      "So geht es weiter:",
      `1. Profil mit Beschreibung, Öffnungszeiten und Fotos ergänzen: ${base}/gym/profile`,
      `2. QR-Code für den Check-in am Empfang anzeigen, am besten auf einem Tablet: ${base}/gym/qr`,
      "3. Braucht jemand im Team Zugang? Die Person erstellt ein Konto, und Sie schicken uns deren E-Mail-Adresse.", "",
      `Die Anleitung zum Abhaken und Ausprobieren: ${base}/partners/anleitung`, "",
      "Melden Sie sich mit derselben E-Mail-Adresse an wie bei der Bewerbung. Bei Fragen antworten Sie einfach auf diese E-Mail.",
      ...closing,
    ] },
  }[mail.kind];
  return { subject: content.subject, text: content.lines.join("\n") };
}

/** Sends open mails about studio applications (migration 0040). Never throws: a mail problem must not fail an application. */
export async function sendOpenPartnerMails(client?: Rpc, limit = 10) {
  const from = process.env.MEMBER_MAIL_FROM;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  let sent = 0, failed = 0;
  if (!process.env.BREVO_API_KEY || !from || !appUrl) return { sent, failed };
  try {
    const db = client ?? createAdminSupabaseClient();
    const { data, error } = await db.rpc("claim_partner_mails", { p_limit: limit });
    if (error) {
      // Before the migration the function does not exist yet; nothing is noted then either.
      if (["42883", "PGRST202"].includes(error.code ?? "")) return { sent, failed };
      console.error("partner_mail.claim_failed", { code: error.code });
      return { sent, failed: 1 };
    }
    await Promise.all(((data ?? []) as PartnerMail[]).map(async mail => {
      const team = OPERATOR.email;
      const to = mail.kind === "team" ? team : mail.email;
      // The key (the mail's UUID) keeps Brevo from sending twice when marking fails and the mail is offered again.
      const ok = to ? await sendMail({ from, to: [to], replyTo: (mail.kind === "team" ? mail.email : team) ?? undefined, ...partnerMailText(mail, appUrl), idempotencyKey: mail.id }) : false;
      if (!ok) { failed += 1; return; }
      sent += 1;
      const marked = await db.rpc("mark_partner_mail_sent", { p_id: mail.id });
      if (marked.error) console.error("partner_mail.mark_failed", { code: marked.error.code });
    }));
  } catch (failure) { failed += 1; console.error("partner_mail.failed", { message: failure instanceof Error ? failure.message : "unknown" }); }
  return { sent, failed };
}
