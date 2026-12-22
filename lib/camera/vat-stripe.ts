import type Stripe from "stripe";
import { CH_VAT_PERCENT } from "@/lib/camera/vat";

const MARKER = "ch_vat_standard";
const cached = new Map<"exclusive" | "inclusive", string>();

/**
 * Id of the Swiss VAT tax rate: exclusive on top of the net camera package price (default), or inclusive for the
 * member plans, whose price already contains it. STRIPE_CAMERA_TAX_RATE_ID only replaces the exclusive one. Finds
 * the rate Gymora created earlier (metadata.gymora) or creates it once. Tax rates cannot change
 * their percentage, so a new rate (and a code change of CH_VAT_PERCENT) is needed if the Swiss rate changes.
 */
export async function swissVatRateId(stripe: Stripe, { inclusive = false }: { inclusive?: boolean } = {}) {
  const configured = inclusive ? undefined : process.env.STRIPE_CAMERA_TAX_RATE_ID?.trim();
  if (configured) return configured;
  const kind = inclusive ? "inclusive" : "exclusive";
  const known = cached.get(kind);
  if (known) return known;
  const existing = await stripe.taxRates.list({ active: true, inclusive, limit: 100 });
  const match = existing.data.find(rate => rate.metadata?.gymora === MARKER && rate.percentage === CH_VAT_PERCENT && rate.country === "CH");
  const rate = match ?? await stripe.taxRates.create({
    display_name: "MWST",
    description: `Schweizer Mehrwertsteuer ${String(CH_VAT_PERCENT).replace(".", ",")} %`,
    percentage: CH_VAT_PERCENT,
    inclusive,
    country: "CH",
    jurisdiction: "CH",
    tax_type: "vat",
    metadata: { gymora: MARKER },
  });
  cached.set(kind, rate.id);
  return rate.id;
}

/** Tests only: forget the cached rate ids. */
export function resetSwissVatRateCache() {
  cached.clear();
}
