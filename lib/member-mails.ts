import { formatMoney } from "@/lib/format";
import { BALANCE_VALID_MONTHS } from "@/lib/legal";
import { sendMail } from "@/lib/mail";

export type MemberMail = {
  id: string; kind: "welcome" | "payment_failed" | "cancelled" | "ended"; email: string; name: string | null; ends_at: string | null;
  plan: string; price: number | string; currency: string; reward: number | string; minutes: number; renews_at: string | null;
};
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> };

const day = (value: string | null) => value ? new Date(value).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" }) : null;

const BALANCE_AFTER_END = `Hast du noch Guthaben, bleibt es nach dem Ende ${BALANCE_VALID_MONTHS} Monate gültig: Mit einem neuen Abo kannst du es weiter nutzen, danach verfällt es.`;

/** Subject and text in the member's tone (Du). */
export function memberMailText(mail: MemberMail, appUrl: string) {
  const base = appUrl.replace(/\/+$/, "");
  const manage = `${base}/member/profile#abo`;
  const ends = day(mail.ends_at);
  const first = mail.name?.trim().split(/\s+/)[0];
  const content = {
    welcome: { subject: "Willkommen bei Gymora", lines: [
      `schön, dass du dabei bist. Dein Abo «${mail.plan}» läuft${day(mail.renews_at) ? ` und verlängert sich am ${day(mail.renews_at)}` : ""}.`, "",
      "So funktioniert es:",
      `1. Partner-Gym aussuchen: ${base}/member/gyms`,
      "2. Beim Kommen den QR-Code am Empfang scannen und beim Gehen noch einmal.",
      `3. Ab ${mail.minutes} Minuten Training sammelst du ${formatMoney(Number(mail.reward), mail.currency)} Guthaben, höchstens einmal pro Tag.`, "",
      "Dein Guthaben ziehen wir automatisch von der nächsten Monatsrechnung ab.",
    ] },
    payment_failed: { subject: "Deine Zahlung hat nicht geklappt", lines: [
      `die Zahlung für dein Abo «${mail.plan}» ist fehlgeschlagen. Bis sie durchgeht, kannst du nicht einchecken.`, "",
      `Prüfe bitte dein Zahlungsmittel oder hinterlege ein anderes: ${manage}`, "",
      "Hast du das schon erledigt, musst du nichts weiter tun.",
    ] },
    cancelled: { subject: "Deine Kündigung ist eingegangen", lines: [
      `wir bestätigen die Kündigung deines Abos «${mail.plan}».${ends ? ` Es endet am ${ends}.` : ""}`, "",
      "Bis dahin kannst du wie gewohnt trainieren. Es kommt keine weitere Rechnung, darum wird auch kein Guthaben mehr abgezogen.", "",
      BALANCE_AFTER_END, "",
      `Anders überlegt? Bis zum Ende kannst du die Kündigung zurücknehmen: ${manage}`,
    ] },
    ended: { subject: "Dein Abo ist beendet", lines: [
      `dein Abo «${mail.plan}» ist${ends ? ` seit dem ${ends}` : ""} beendet. Es wird nichts mehr abgebucht, und Check-ins sind nicht mehr möglich.`, "",
      BALANCE_AFTER_END, "",
      `Möchtest du wieder trainieren, kannst du jederzeit ein neues Abo abschliessen: ${base}/member`,
    ] },
  }[mail.kind];
  return { subject: content.subject, text: [`Hallo${first ? ` ${first}` : ""}`, "", ...content.lines, "", "Sportliche Grüsse", "Gymora"].join("\n") };
}

/** Lets reward balances lapse 12 months after the last subscription ended (migration 0034). Never throws. */
export async function expireRewardBalances(db: Rpc) {
  try {
    const { data, error } = await db.rpc("expire_reward_balances", {});
    if (!error) return Number(data ?? 0);
    // Before the migration the function does not exist yet; nothing is due then either.
    if (!["42883", "PGRST202"].includes(error.code ?? "")) console.error("reward.expiry_failed", { code: error.code });
  } catch (failure) { console.error("reward.expiry_failed", { message: failure instanceof Error ? failure.message : "unknown" }); }
  return 0;
}

/** Sends open member mails (migration 0030). Never throws: a mail problem must not fail a Stripe webhook. */
export async function sendOpenMemberMails(db: Rpc, limit = 10) {
  const from = process.env.MEMBER_MAIL_FROM;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!process.env.BREVO_API_KEY || !from || !appUrl) return { configured: false, sent: 0, failed: 0 };
  let sent = 0, failed = 0;
  try {
    const { data, error } = await db.rpc("claim_member_mails", { p_limit: limit });
    if (error) { console.error("member_mail.claim_failed", { code: error.code }); return { configured: true, sent, failed: 1 }; }
    await Promise.all(((data ?? []) as MemberMail[]).map(async mail => {
      // The key (the mail's UUID) keeps Brevo from sending twice when marking fails and the mail is offered again.
      const ok = await sendMail({ from, to: [mail.email], ...memberMailText(mail, appUrl), idempotencyKey: mail.id });
      if (!ok) { failed += 1; return; }
      sent += 1;
      const marked = await db.rpc("mark_member_mail_sent", { p_id: mail.id });
      if (marked.error) console.error("member_mail.mark_failed", { code: marked.error.code });
    }));
  } catch (failure) { failed += 1; console.error("member_mail.failed", { message: failure instanceof Error ? failure.message : "unknown" }); }
  return { configured: true, sent, failed };
}
