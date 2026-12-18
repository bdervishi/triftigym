/** Reasons raised by process_checkin / complete_checkin that the member can act on. */
export const checkinFailureMessages: Record<string, string> = {
  qr_not_valid: "Dieser Code ist ungültig oder abgelaufen. Bitte den aktuellen QR-Code am Empfang scannen oder den Code darunter eintippen.",
  too_many_attempts: "Zu viele falsche Codes. Warte 15 Minuten oder scanne den QR-Code am Empfang.",
  invalid_qr_token: "Dieser Code ist ungültig. Bitte den QR-Code am Empfang scannen.",
  membership_not_active: "Du hast keine aktive Mitgliedschaft. Schliesse zuerst unter „Home“ ein Abo ab.",
  checkin_already_open: "Du bist bereits eingecheckt. Beende zuerst dein laufendes Training mit dem QR-Code am Empfang.",
  qr_wrong_location: "Das ist der Code eines anderen Standorts. Bitte den Code dort scannen, wo du eingecheckt hast.",
  checkin_not_open: "Dieses Training ist bereits beendet oder abgelaufen.",
  checkin_not_found: "Dieses Training wurde nicht gefunden.",
};

type CheckoutResult = { reward_status?: string; reason?: string; amount?: number | string; currency?: string; minimum_minutes?: number; duration_minutes?: number | null; idempotent?: boolean };
/** What the member sees after ending a session. */
export function checkoutResultMessage(result: CheckoutResult) {
  if (result.idempotent) return "Dieses Training ist bereits beendet.";
  if (result.reward_status === "available") return `Training beendet. ${result.currency ?? "CHF"} ${Number(result.amount ?? 0).toFixed(2)} sind in deinem Wallet freigegeben.`;
  if (result.reason === "session_too_short") return `Training beendet nach ${result.duration_minutes ?? 0} Minuten. Für einen Reward braucht es mindestens ${result.minimum_minutes ?? 45} Minuten.`;
  if (result.reason === "session_expired") return "Dieser Check-in war älter als 5 Stunden und wurde ohne Reward beendet. Beim nächsten Mal beim Gehen den QR-Code scannen.";
  if (result.reward_status === "held") return "Training beendet. Der Reward wird geprüft, weil heute schon ein Training belohnt wurde.";
  return "Training beendet. Heute gibt es keinen weiteren Reward.";
}
