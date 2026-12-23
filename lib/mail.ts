/** Splits "Gymora <abo@example.ch>" (or a bare address) into the sender object Brevo expects; null when unreadable. */
export function parseSender(value: string | undefined): { email: string; name?: string } | null {
  const match = /^\s*(?:"?([^"<>]*?)"?\s*<([^<>\s]+@[^<>\s]+)>|([^<>\s]+@[^<>\s]+))\s*$/.exec(value ?? "");
  if (!match) return null;
  return match[3] ? { email: match[3] } : { email: match[2], ...(match[1] ? { name: match[1] } : {}) };
}

/** Sends one plain-text e-mail through the Brevo REST API. False when it did not work; the reason is only logged. */
export async function sendMail({ from, to, replyTo, subject, text, idempotencyKey }: { from: string | undefined; to: string[]; replyTo?: string; subject: string; text: string; /** A UUID; Brevo refuses the same one again for a while. */ idempotencyKey?: string }) {
  const key = process.env.BREVO_API_KEY;
  if (!key || !from || !to.length) return false;
  const sender = parseSender(from);
  if (!sender) { console.error("mail.failed", { message: "invalid_sender" }); return false; }
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
      // No personal open tracking; Brevo ignores the field on accounts without this feature.
      body: JSON.stringify({ sender, to: to.map(email => ({ email, contactPixelTrackingConsent: false })), ...(replyTo ? { replyTo: { email: replyTo } } : {}), subject, textContent: text, ...(idempotencyKey ? { headers: { idempotencyKey } } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return true;
    const code = ((await response.json().catch(() => null)) as { code?: string } | null)?.code;
    // Brevo already has a mail with this key: it went out earlier and only our own note of it is missing.
    if (idempotencyKey && code === "duplicate_parameter") return true;
    // Only the short code: Brevo's message can repeat addresses.
    console.error("mail.failed", { status: response.status, code });
    return false;
  } catch (error) {
    console.error("mail.failed", { message: error instanceof Error ? error.message : "unknown" });
    return false;
  }
}
