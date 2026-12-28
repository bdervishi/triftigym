import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { z } from "zod";
import { memberVatPercent } from "@/lib/camera/vat";
import { swissVatRateId } from "@/lib/camera/vat-stripe";
import { getStripe } from "@/lib/stripe";
import { TERMS_VERSION } from "@/lib/legal";
import { salesOpen } from "@/lib/sales";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";

const checkoutSchema = z.object({ planId: z.guid(), termsVersion: z.string().max(20).optional(), age: z.enum(["adult", "guardian_consent"]).optional() }).strict();
type MembershipRow = { status: string; stripe_customer_id: string | null; stripe_subscription_id: string | null };
/** A payment page stays open for one hour (Stripe's default is a day), so looking back two hours finds every open one. */
const OPEN_SECONDS = 3600;

/**
 * Closes payment pages the member still has open, e.g. in another tab: paying in both would start two subscriptions.
 * Returns true when one of them is already paid but its membership has not arrived here yet.
 */
async function closeOtherCheckouts(stripe: Stripe, userId: string, memberships: MembershipRow[]) {
  try {
    const recent = await stripe.checkout.sessions.list({ created: { gte: Math.floor(Date.now() / 1000) - 2 * OPEN_SECONDS }, limit: 100 }).autoPagingToArray({ limit: 1000 });
    const own = recent.filter(session => session.client_reference_id === userId && session.metadata?.plan_id);
    const known = new Set(memberships.map(row => row.stripe_subscription_id));
    if (own.some(session => session.status === "complete" && !known.has(typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null))) return true;
    for (const session of own) if (session.status === "open") await stripe.checkout.sessions.expire(session.id);
  } catch (error) { console.error("billing.close_checkouts_failed", { message: error instanceof Error ? error.message : "unknown" }); }
  return false;
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte wähle einen gültigen Tarif." }, { status: 400 });
  const { planId, termsVersion, age } = parsed.data;
  // The member accepted another wording than the current one, e.g. in a tab opened before the change.
  if (!age || termsVersion !== TERMS_VERSION) return NextResponse.json({ error: "Bitte bestätige zuerst die AGB und dein Alter. Lade die Seite neu, falls die Auswahl fehlt." }, { status: 400 });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Die Online-Buchung ist noch nicht eingerichtet. Es wurde nichts belastet." }, { status: 503 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an, bevor du ein Abo abschliesst." }, { status: 401 });
    // One current membership per member: a second subscription would also break the webhook sync.
    const { data: rows, error: existingError } = await supabase.from("memberships").select("status,stripe_customer_id,stripe_subscription_id").eq("user_id", user.id).order("started_at", { ascending: false });
    if (existingError) return NextResponse.json({ error: "Mitgliedschaft konnte nicht geprüft werden." }, { status: 503 });
    const memberships = (rows ?? []) as MembershipRow[];
    if (memberships.some(row => (CURRENT_MEMBERSHIP_STATUSES as readonly string[]).includes(row.status))) return NextResponse.json({ error: "Du hast bereits eine Mitgliedschaft. Ein zweites Abo ist nicht nötig." }, { status: 409 });
    const open = await salesOpen(supabase);
    if (open === null) return NextResponse.json({ error: "Die Buchung ist gerade nicht erreichbar. Bitte versuche es in ein paar Minuten noch einmal." }, { status: 503 });
    if (!open) return NextResponse.json({ error: "Abos sind noch nicht buchbar. Trag dich auf der Warteliste ein, dann melden wir uns zum Start." }, { status: 409 });
    const { data: plan, error: planError } = await supabase.from("membership_plans").select("stripe_price_id").eq("id", planId).eq("active", true).maybeSingle();
    if (planError || !plan?.stripe_price_id) return NextResponse.json({ error: "Dieser Tarif ist aktuell nicht buchbar." }, { status: 409 });
    const base = appUrl.replace(/\/+$/, "");
    // Stripe keeps which terms the member accepted and how old they said they are, with the time of the order.
    const metadata = { plan_id: planId, user_id: user.id, terms_version: termsVersion, age_statement: age };
    const stripe = getStripe();
    if (await closeOtherCheckouts(stripe, user.id, memberships)) return NextResponse.json({ error: "Deine Zahlung ist schon eingegangen. Deine Mitgliedschaft wird gerade aktiviert, bitte lade die Seite in einer Minute neu." }, { status: 409 });
    // The plan price contains the VAT. As the subscription's default rate it also applies to the reward deduction on
    // later invoices, so VAT is only shown on what the member really pays.
    const vatRate = memberVatPercent() === null ? null : await swissVatRateId(stripe, { inclusive: true });
    const order: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      line_items: [{ price: plan.stripe_price_id, quantity: 1 }],
      client_reference_id: user.id,
      expires_at: Math.floor(Date.now() / 1000) + OPEN_SECONDS,
      success_url: `${base}/member?membership=success`,
      cancel_url: `${base}/member?membership=cancelled`,
      subscription_data: { metadata, ...(vatRate ? { default_tax_rates: [vatRate] } : {}) },
      metadata,
    };
    // Who comes back keeps their Stripe customer, so the portal shows all invoices and saved payment methods.
    const customer = memberships.find(row => row.stripe_customer_id)?.stripe_customer_id;
    const byEmail = () => stripe.checkout.sessions.create({ ...order, customer_email: user.email });
    const session = customer
      ? await stripe.checkout.sessions.create({ ...order, customer }).catch(failure => {
        const { code, param } = (failure ?? {}) as { code?: string; param?: string };
        if (code !== "resource_missing" || param !== "customer") throw failure;
        return byEmail(); // deleted at Stripe
      })
      : await byEmail();
    if (!session.url) throw new Error("checkout_session_without_url");
    return NextResponse.json({ url: session.url });
  } catch (error) { console.error("billing.checkout_failed", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Der Bezahlvorgang konnte nicht gestartet werden. Bitte versuche es erneut." }, { status: 500 }); }
}
