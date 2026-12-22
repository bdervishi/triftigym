export const CURRENT_MEMBERSHIP_STATUSES = ["active", "trialing", "past_due", "paused"] as const;

type StripePriceLike = {
  active: boolean;
  type: string;
  currency: string;
  unit_amount: number | null;
  recurring: { interval: string; interval_count: number } | null;
};
type PlanLike = { price: number | string; currency: string };

/** Returns null if the Stripe price may back the plan, otherwise a German reason for the admin. */
export function stripePriceMismatch(price: StripePriceLike, plan: PlanLike): string | null {
  if (!price.active) return "Der Stripe-Preis ist nicht aktiv.";
  if (price.type !== "recurring" || !price.recurring) return "Der Stripe-Preis muss ein wiederkehrender Preis sein.";
  if (price.recurring.interval !== "month" || price.recurring.interval_count !== 1) return "Der Stripe-Preis muss monatlich abgerechnet werden.";
  if (price.currency.toUpperCase() !== plan.currency.trim().toUpperCase()) return `Währung passt nicht: Stripe ${price.currency.toUpperCase()}, Tarif ${plan.currency.trim().toUpperCase()}.`;
  const expected = Math.round(Number(plan.price) * 100);
  if (price.unit_amount !== expected) return `Betrag passt nicht: Stripe ${((price.unit_amount ?? 0) / 100).toFixed(2)}, Tarif ${(expected / 100).toFixed(2)}.`;
  return null;
}

/** Why Stripe did not return the price, for the admin who set up the key. Stripe's own text can contain parts of the key. */
export function stripePriceFailure(error: unknown): string {
  const { statusCode, code } = (error ?? {}) as { statusCode?: number; code?: string };
  if (code === "secret_key_required") return "In STRIPE_SECRET_KEY steht der veröffentlichbare Schlüssel (pk_…). Nötig ist der geheime.";
  if (statusCode === 401) return "Stripe lehnt den Schlüssel in STRIPE_SECRET_KEY ab. Bitte in Vercel neu eintragen und neu veröffentlichen.";
  if (statusCode === 403) return "Dem Schlüssel in STRIPE_SECRET_KEY fehlt die Berechtigung, Preise zu lesen.";
  if (code === "resource_missing") return "Stripe kennt diese Preis-ID nicht. Der Schlüssel in STRIPE_SECRET_KEY gehört vermutlich zu einem anderen Konto oder zum Testmodus.";
  return "Stripe ist gerade nicht erreichbar. Bitte versuche es später erneut.";
}

/** Seconds a gym QR code is valid and how often the display fetches a new one. */
export const QR_VALID_SECONDS = 180;
export const QR_REFRESH_SECONDS = 60;
