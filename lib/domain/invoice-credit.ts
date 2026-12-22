import type Stripe from "stripe";

type InvoiceLike = {
  id?: string; status?: string | null; billing_reason?: string | null; currency?: string | null; customer?: string | { id: string } | null;
  default_tax_rates?: Array<string | { id: string }> | null; total?: number | null; amount_due?: number | null;
  subscription?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
};
type Credit = { id: string; status: "reserved" | "applied" | "returned"; amount_cents: number; currency: string; existing: boolean };
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };
type StripeLike = {
  invoiceItems: Pick<Stripe["invoiceItems"], "create" | "list">;
  invoices: Pick<Stripe["invoices"], "retrieve">;
};

const MISSING_FUNCTION = new Set(["42883", "PGRST202"]);
const idOf = (value: string | { id: string } | null | undefined) => typeof value === "string" ? value : value?.id ?? null;

/** What a renewal draft may be reduced by, or null when the invoice is not a renewal draft of a subscription. */
export function creditableInvoice(object: unknown) {
  const invoice = (object ?? {}) as InvoiceLike;
  // The first invoice of a subscription is already final when Stripe announces it; only renewals wait as a draft.
  if (!invoice.id || invoice.status !== "draft" || invoice.billing_reason !== "subscription_cycle") return null;
  const subscription = idOf(invoice.subscription) ?? idOf(invoice.parent?.subscription_details?.subscription);
  const customer = idOf(invoice.customer);
  const amount = Math.min(invoice.total ?? 0, invoice.amount_due ?? invoice.total ?? 0);
  if (!subscription || !customer || !invoice.currency || amount <= 0) return null;
  return { id: invoice.id, subscription, customer, currency: invoice.currency, amount, taxRates: (invoice.default_tax_rates ?? []).flatMap(rate => idOf(rate) ?? []) };
}

/**
 * Deducts the member's reward balance from a renewal invoice while it is still a draft (invoice.created).
 * Every step can be repeated: the database books one credit per invoice, and before adding the line again the
 * invoice is checked for it. Throws on temporary failures, so the webhook answers 500 and Stripe delivers again;
 * until then Stripe holds the invoice back.
 */
export async function applyInvoiceCredit(object: unknown, { db, stripe }: { db: Rpc; stripe: () => StripeLike }) {
  const invoice = creditableInvoice(object);
  if (!invoice) return "skipped" as const;
  const { data, error } = await db.rpc("reserve_invoice_credit", { p_invoice_id: invoice.id, p_subscription_id: invoice.subscription, p_amount_cents: invoice.amount, p_currency: invoice.currency });
  // Before migration 0029 the invoice goes out unchanged and the balance stays in the wallet.
  if (error && MISSING_FUNCTION.has(error.code ?? "")) { console.warn("billing.credit_not_installed"); return "skipped" as const; }
  if (error) throw new Error("invoice_credit_reserve_failed");
  const credit = data as Credit | null;
  if (!credit || credit.status !== "reserved") return "skipped" as const;

  const api = stripe();
  const findItem = async () => (await api.invoiceItems.list({ invoice: invoice.id, limit: 100 })).data.find(item => item.metadata?.reward_credit_id === credit.id)?.id;
  let itemId = credit.existing ? await findItem() : undefined;
  if (!itemId) {
    try {
      itemId = (await api.invoiceItems.create({
        customer: invoice.customer, invoice: invoice.id, amount: -credit.amount_cents, currency: invoice.currency,
        description: "Gymora-Guthaben aus deinen Trainings", metadata: { reward_credit_id: credit.id },
        // Same VAT as the subscription: the deduction lowers the price, so it lowers the VAT too.
        ...(invoice.taxRates.length ? { tax_rates: invoice.taxRates } : {}),
      }, { idempotencyKey: `reward-credit-${credit.id}` })).id;
    } catch (failure) {
      // Only when Stripe confirms that the invoice can no longer be changed and lacks the line, the balance goes back.
      if (!await noLongerDraft(api, invoice.id)) throw failure;
      itemId = await findItem().catch(cause => { if ((cause as { code?: string }).code === "resource_missing") return undefined; throw cause; });
      if (!itemId) { await returnInvoiceCredit(invoice.id, "invoice_not_editable", db); return "returned" as const; }
    }
  }
  const confirmed = await db.rpc("confirm_invoice_credit", { p_invoice_id: invoice.id, p_item_id: itemId });
  if (confirmed.error) throw new Error("invoice_credit_confirm_failed");
  return "applied" as const;
}

async function noLongerDraft(api: StripeLike, invoiceId: string) {
  try { return (await api.invoices.retrieve(invoiceId)).status !== "draft"; }
  catch (failure) { return (failure as { code?: string }).code === "resource_missing"; }
}

/** Puts the deducted balance back into the wallet (invoice voided or its draft deleted). */
export async function returnInvoiceCredit(invoiceId: unknown, reason: string, db: Rpc) {
  if (typeof invoiceId !== "string" || !invoiceId) return;
  const { error } = await db.rpc("return_invoice_credit", { p_invoice_id: invoiceId, p_reason: reason });
  if (error && !MISSING_FUNCTION.has(error.code ?? "")) throw new Error("invoice_credit_return_failed");
}
