import { NextResponse } from "next/server";
import { z } from "zod";
import { memberVatPercent } from "@/lib/camera/vat";
import { swissVatRateId } from "@/lib/camera/vat-stripe";
import { getStripe } from "@/lib/stripe";
import { TERMS_VERSION } from "@/lib/legal";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";

const checkoutSchema = z.object({ planId: z.guid(), termsVersion: z.string().max(20).optional(), age: z.enum(["adult", "guardian_consent"]).optional() }).strict();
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
    const { data: existing, error: existingError } = await supabase.from("memberships").select("id").eq("user_id", user.id).in("status", [...CURRENT_MEMBERSHIP_STATUSES]).limit(1);
    if (existingError) return NextResponse.json({ error: "Mitgliedschaft konnte nicht geprüft werden." }, { status: 503 });
    if (existing?.length) return NextResponse.json({ error: "Du hast bereits eine Mitgliedschaft. Ein zweites Abo ist nicht nötig." }, { status: 409 });
    const { data: plan, error: planError } = await supabase.from("membership_plans").select("stripe_price_id").eq("id", planId).eq("active", true).maybeSingle();
    if (planError || !plan?.stripe_price_id) return NextResponse.json({ error: "Dieser Tarif ist aktuell nicht buchbar." }, { status: 409 });
    const base = appUrl.replace(/\/+$/, "");
    // Stripe keeps which terms the member accepted and how old they said they are, with the time of the order.
    const metadata = { plan_id: planId, user_id: user.id, terms_version: termsVersion, age_statement: age };
    const stripe = getStripe();
    // The plan price contains the VAT. As the subscription's default rate it also applies to the reward deduction on
    // later invoices, so VAT is only shown on what the member really pays.
    const vatRate = memberVatPercent() === null ? null : await swissVatRateId(stripe, { inclusive: true });
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: plan.stripe_price_id, quantity: 1 }],
      client_reference_id: user.id,
      customer_email: user.email,
      success_url: `${base}/member?membership=success`,
      cancel_url: `${base}/member?membership=cancelled`,
      subscription_data: { metadata, ...(vatRate ? { default_tax_rates: [vatRate] } : {}) },
      metadata,
    });
    if (!session.url) throw new Error("checkout_session_without_url");
    return NextResponse.json({ url: session.url });
  } catch (error) { console.error("billing.checkout_failed", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Der Bezahlvorgang konnte nicht gestartet werden. Bitte versuche es erneut." }, { status: 500 }); }
}
