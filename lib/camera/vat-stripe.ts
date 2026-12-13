import type Stripe from "stripe";
import { CH_VAT_PERCENT } from "@/lib/camera/vat";

const MARKER = "ch_vat_standard";
let cached: string | undefined;

/**
 * Id of the exclusive Swiss VAT tax rate for the camera package subscription. Uses STRIPE_CAMERA_TAX_RATE_ID when
 * set; otherwise finds the rate Gymora created earlier (metadata.gymora) or creates it once. Tax rates cannot change
 * their percentage, so a new rate (and a code change of CH_VAT_PERCENT) is needed if the Swiss rate changes.
 */
export async function swissVatRateId(stripe: Stripe) {
  const configured = process.env.STRIPE_CAMERA_TAX_RATE_ID?.trim();
  if (configured) return configured;
  if (cached) return cached;
  const existing = await stripe.taxRates.list({ active: true, inclusive: false, limit: 100 });
  const match = existing.data.find(rate => rate.metadata?.gymora === MARKER && rate.percentage === CH_VAT_PERCENT && rate.country === "CH");
  const rate = match ?? await stripe.taxRates.create({
    display_name: "MWST",
    description: `Schweizer Mehrwertsteuer ${String(CH_VAT_PERCENT).replace(".", ",")} %`,
    percentage: CH_VAT_PERCENT,
    inclusive: false,
    country: "CH",
    jurisdiction: "CH",
    tax_type: "vat",
    metadata: { gymora: MARKER },
  });
  cached = rate.id;
  return rate.id;
}

/** Tests only: forget the cached rate id. */
export function resetSwissVatRateCache() {
  cached = undefined;
}
