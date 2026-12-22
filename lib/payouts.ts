import type Stripe from "stripe";
import { isCameraPackageEvent } from "@/lib/camera/billing";

/** Income of one month from member subscriptions, in Rappen: what the studio pool is calculated from. */
export type MonthMoney = { payments: number; collected: number; refunded: number; vat: number; fees: number };

function chargeOf(source: Stripe.BalanceTransaction["source"]): Stripe.Charge | null {
  if (!source || typeof source === "string") return null;
  if (source.object === "charge") return source;
  const charge = "charge" in source ? source.charge : null;
  return charge && typeof charge === "object" && charge.object === "charge" ? charge : null;
}

/**
 * Adds up Stripe's balance entries. Payments, refunds and disputes all count in the month they were booked.
 * Only invoices of member subscriptions count; camera packages and everything without a subscription stay out.
 */
export function sumMonthMoney(entries: Iterable<Stripe.BalanceTransaction>): MonthMoney {
  const money: MonthMoney = { payments: 0, collected: 0, refunded: 0, vat: 0, fees: 0 };
  let vat = 0;
  for (const entry of entries) {
    const invoice = chargeOf(entry.source)?.invoice;
    if (!invoice || typeof invoice !== "object" || !invoice.subscription || isCameraPackageEvent(invoice)) continue;
    // A pool in Swiss francs cannot take in other currencies; better no figures than wrong ones.
    if (entry.currency !== "chf") throw new Error("payout_currency_unsupported");
    if (entry.amount > 0) { money.collected += entry.amount; if (entry.source && typeof entry.source === "object" && entry.source.object === "charge") money.payments += 1; }
    else money.refunded -= entry.amount;
    // The invoice's VAT, in proportion: a refund takes its share back.
    if (invoice.total > 0) vat += (invoice.tax ?? 0) * entry.amount / invoice.total;
    money.fees += entry.fee;
  }
  money.vat = Math.round(vat);
  return money;
}

export async function readMonthMoney(stripe: Stripe, from: number, to: number): Promise<MonthMoney> {
  const entries: Stripe.BalanceTransaction[] = [];
  for await (const entry of stripe.balanceTransactions.list({ created: { gte: from, lt: to }, limit: 100, expand: ["data.source.invoice", "data.source.charge.invoice"] })) entries.push(entry);
  return sumMonthMoney(entries);
}
