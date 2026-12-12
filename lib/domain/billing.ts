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

/** Seconds a gym QR code is valid and how often the display fetches a new one. */
export const QR_VALID_SECONDS = 180;
export const QR_REFRESH_SECONDS = 60;
