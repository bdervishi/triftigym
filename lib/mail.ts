/** Sends one plain-text e-mail through the Resend REST API. False when it did not work; the reason is only logged. */
export async function sendMail({ from, to, subject, text, idempotencyKey }: { from: string | undefined; to: string[]; subject: string; text: string; idempotencyKey?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !from || !to.length) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error("mail.failed", { status: response.status });
    return response.ok;
  } catch (error) {
    console.error("mail.failed", { message: error instanceof Error ? error.message : "unknown" });
    return false;
  }
}
