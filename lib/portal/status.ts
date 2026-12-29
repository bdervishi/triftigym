/** warn and alert mean "somebody has to act" and are the only coloured tones; good is finished or running, info and neutral are on their way or over. */
export type Tone = "good" | "warn" | "alert" | "info" | "neutral" | "accent";
export type StatusInfo = { label: string; tone: Tone };

/** All status values the portal shows, by vocabulary. Unknown values fall back to a neutral badge. */
const vocabularies: Record<string, Record<string, StatusInfo>> = {
  membership: {
    active: { label: "Aktiv", tone: "good" }, trialing: { label: "Testphase", tone: "info" }, past_due: { label: "Zahlung offen", tone: "warn" },
    paused: { label: "Pausiert", tone: "neutral" }, cancelled: { label: "Gekündigt", tone: "neutral" }, expired: { label: "Abgelaufen", tone: "neutral" },
  },
  checkin: {
    checked_in: { label: "Läuft", tone: "accent" }, checked_out: { label: "Abgeschlossen", tone: "good" }, invalid: { label: "Ungültig", tone: "neutral" }, cancelled: { label: "Abgelaufen", tone: "neutral" },
  },
  reward: {
    pending: { label: "Vorgemerkt", tone: "info" }, available: { label: "Freigegeben", tone: "good" }, held: { label: "In Prüfung", tone: "info" },
    reversed: { label: "Storniert", tone: "neutral" }, cancelled: { label: "Verfallen", tone: "neutral" },
  },
  payout: {
    pending: { label: "Geplant", tone: "info" }, available: { label: "Bereit", tone: "info" }, in_transit: { label: "Unterwegs", tone: "info" },
    paid: { label: "Ausgezahlt", tone: "good" }, failed: { label: "Fehlgeschlagen", tone: "alert" }, cancelled: { label: "Abgebrochen", tone: "neutral" },
  },
  gym: {
    pending: { label: "Neu", tone: "warn" }, under_review: { label: "In Prüfung", tone: "warn" }, approved: { label: "Freigegeben", tone: "good" },
    rejected: { label: "Abgelehnt", tone: "neutral" }, suspended: { label: "Gesperrt", tone: "neutral" },
  },
  application: {
    new: { label: "Eingegangen", tone: "warn" }, reviewing: { label: "In Prüfung", tone: "warn" }, accepted: { label: "Freigegeben", tone: "good" }, rejected: { label: "Abgelehnt", tone: "neutral" },
  },
  review: {
    open: { label: "Offen", tone: "alert" }, reviewing: { label: "In Bearbeitung", tone: "warn" }, resolved: { label: "Erledigt", tone: "good" }, dismissed: { label: "Verworfen", tone: "neutral" },
  },
  severity: { low: { label: "Niedrig", tone: "neutral" }, medium: { label: "Mittel", tone: "info" }, high: { label: "Hoch", tone: "accent" }, critical: { label: "Kritisch", tone: "accent" } },
  stripe: { received: { label: "Empfangen", tone: "info" }, processed: { label: "Verarbeitet", tone: "good" }, failed: { label: "Fehler", tone: "alert" } },
  role: {
    platform_admin: { label: "Administrator", tone: "accent" }, gym_owner: { label: "Gym-Inhaber", tone: "info" }, gym_manager: { label: "Gym-Team", tone: "info" }, member: { label: "Mitglied", tone: "neutral" },
  },
  active: { true: { label: "Aktiv", tone: "good" }, false: { label: "Inaktiv", tone: "neutral" } },
  device: { available: { label: "Frei", tone: "good" }, occupied: { label: "Belegt", tone: "info" }, clearing: { label: "Wird frei", tone: "info" }, offline: { label: "Keine Kameradaten", tone: "neutral" } },
  fraud: { clear: { label: "Unauffällig", tone: "good" }, flagged: { label: "Markiert", tone: "accent" }, blocked: { label: "Blockiert", tone: "neutral" }, review: { label: "Prüfen", tone: "warn" } },
};

export type Vocabulary = keyof typeof vocabularies;

export function statusInfo(vocabulary: string, value: unknown): StatusInfo {
  const key = String(value ?? "");
  return vocabularies[vocabulary]?.[key] ?? { label: key ? key.replaceAll("_", " ") : "—", tone: "neutral" };
}

/** Values of a vocabulary in their natural order (used for filter chips and board columns). */
export function statusOrder(vocabulary: string) {
  return Object.keys(vocabularies[vocabulary] ?? {});
}

const auditActions: Record<string, string> = {
  "plan.updated": "Tarif geändert", "plan.created": "Tarif erstellt", "plan.stripe_linked": "Stripe-Preis verknüpft",
  "checkin.created": "Check-in erfasst", "checkin.expired": "Training abgelaufen", "checkin.completed": "Training beendet",
  "reward.cancelled": "Reward verfallen", "reward.redeemed": "Guthaben von Rechnung abgezogen", "reward.redemption_returned": "Guthaben zurückgebucht", "gym.onboarded": "Gym aufgenommen", "member.invited": "Mitglied eingeladen",
  "partner_application.reviewed": "Bewerbung bearbeitet", "partner_application.submitted": "Bewerbung eingegangen",
  "stripe.duplicate_subscription": "Doppeltes Stripe-Abo", "stripe.subscription_unmatched": "Stripe-Abo ohne Konto",
  "partner.approved": "Partner freigegeben", "gym.status_changed": "Studio-Status geändert", "review.closed": "Prüffall erledigt", "gym.owner_assigned": "Studio-Inhaber zugewiesen", "gym.profile_updated": "Studio-Profil geändert", "gym.photo_added": "Studio-Foto hinzugefügt", "gym.photo_removed": "Studio-Foto gelöscht", "camera_key.created": "Kamera-Schlüssel erstellt", "camera_key.revoked": "Kamera-Schlüssel gesperrt",
  "sales.opened": "Abo-Verkauf geöffnet", "sales.paused": "Abo-Verkauf pausiert", "waitlist.entry_deleted": "Eintrag der Warteliste gelöscht", "gym.tour_saved": "360°-Rundgang gespeichert", "waitlist.news_released": "Nachricht an die Warteliste freigegeben", "waitlist.news_stopped": "Nachricht an die Warteliste gestoppt", "payout.month_closed": "Studio-Abrechnung abgeschlossen", "payout.month_reopened": "Studio-Abrechnung zurückgenommen", "payout.paid": "Auszahlung überwiesen", "payout.paid_undone": "Überweisung zurückgenommen", "payout.settings_changed": "Studio-Vergütung geändert",
};
export function auditLabel(action: unknown) {
  const key = String(action ?? "");
  return auditActions[key] ?? key.replaceAll(/[._]/g, " ");
}

const stripeTypes: Record<string, string> = {
  "customer.subscription.created": "Abo abgeschlossen", "customer.subscription.updated": "Abo geändert", "customer.subscription.deleted": "Abo beendet",
  "customer.subscription.paused": "Abo pausiert", "customer.subscription.resumed": "Abo fortgesetzt",
  "invoice.created": "Rechnung erstellt", "invoice.voided": "Rechnung storniert", "invoice.deleted": "Rechnungsentwurf gelöscht", "invoice.paid": "Rechnung bezahlt", "invoice.payment_failed": "Zahlung fehlgeschlagen", "checkout.session.completed": "Checkout abgeschlossen",
};
export function stripeEventLabel(type: unknown) {
  const key = String(type ?? "");
  return stripeTypes[key] ?? key;
}

const fraudTypes: Record<string, string> = {
  impossible_travel: "Unmögliche Reisezeit", duplicate_device: "Gerät mehrfach genutzt", short_session_pattern: "Auffällig kurze Trainings",
  qr_reuse: "QR-Code wiederverwendet", gps_mismatch: "Standort passt nicht", flagged_checkout: "Checkout markiert",
  duplicate_daily_reward: "Zweites Training am selben Tag", reward_review: "Reward zur Prüfung",
};
export function fraudTypeLabel(type: unknown) {
  const key = String(type ?? "");
  return fraudTypes[key] ?? key.replaceAll("_", " ");
}
