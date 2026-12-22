import { formatMoney } from "@/lib/portal/format";

/**
 * Swiss VAT (MWST) on the camera package subscription. Pure helpers, safe for client components.
 * The Stripe side (tax rate lookup and creation) lives in lib/camera/vat-stripe.ts.
 *
 * STRIPE_CAMERA_TAX_MODE (server-side):
 * - "rate" (default): Swiss standard rate as an exclusive Stripe tax rate on top of the quoted net price.
 * - "automatic": Stripe Tax computes the tax (needs Stripe Tax set up with a Swiss registration).
 * - "none": no VAT, e.g. while the company is not registered for VAT.
 */
export const CH_VAT_PERCENT = 8.1;

export type CameraTaxMode = "rate" | "automatic" | "none";

export function cameraTaxMode(value = process.env.STRIPE_CAMERA_TAX_MODE): CameraTaxMode {
  const mode = (value ?? "").trim().toLowerCase();
  return mode === "automatic" || mode === "none" ? mode : "rate";
}

/** VAT percentage the studio is shown, or null when no VAT is charged. */
export function cameraVatPercent(mode: CameraTaxMode = cameraTaxMode()) {
  return mode === "none" ? null : CH_VAT_PERCENT;
}

/**
 * VAT percentage contained in the member plan price, or null while the company charges no VAT. Being registered for
 * VAT applies to the whole company, so the camera setting "none" also switches it off here.
 */
export function memberVatPercent(mode: CameraTaxMode = cameraTaxMode()) {
  return mode === "none" ? null : CH_VAT_PERCENT;
}

/** Gross amount for a net amount, rounded to Rappen. */
export function withVat(net: number, percent: number) {
  return Math.round(net * (100 + percent)) / 100;
}

/** One-time setup fee that the first payment includes, with VAT when the checkout adds it. */
export function setupFee(net: number, currency: string, vatPercent: number | null | undefined) {
  const amount = formatMoney(net, currency);
  if (vatPercent == null) return `Mit der ersten Zahlung kommt die Einrichtung von einmalig ${amount} dazu.`;
  return `Mit der ersten Zahlung kommt die Einrichtung von einmalig ${amount} zzgl. MWST dazu, also ${formatMoney(withVat(Number(net), vatPercent), currency)} inkl. MWST.`;
}

/** Monthly fee line for the studio: net price plus Swiss VAT when the checkout adds it. */
export function monthlyFee(net: number | null, currency: string, vatPercent: number | null | undefined) {
  if (net == null) return "Monatlicher Betrag gemäss Angebot.";
  const amount = formatMoney(net, currency);
  if (vatPercent == null) return `${amount} pro Monat.`;
  const rate = String(vatPercent).replace(".", ",");
  return `${amount} pro Monat zzgl. ${rate} % MWST, also ${formatMoney(withVat(Number(net), vatPercent), currency)} pro Monat inkl. MWST.`;
}
