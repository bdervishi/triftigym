import { NextResponse } from "next/server";
import { z } from "zod";
import { memberVatPercent } from "@/lib/camera/vat";
import { swissVatRateId } from "@/lib/camera/vat-stripe";
import { getStripe } from "@/lib/stripe";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";

const checkoutSchema = z.object({ planId: z.guid() }).strict();
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte wähle einen gültigen Tarif." }, { status: 400 });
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
    const { data: plan, error: planError } = await supabase.from("membership_plans").select("stripe_price_id").eq("id", parsed.data.planId).eq("active", true).maybeSingle();
    if (planError || !plan?.stripe_price_id) return NextResponse.json({ error: "Dieser Tarif ist aktuell nicht buchbar." }, { status: 409 });
    const base = appUrl.replace(/\/+$/, "");
    const metadata = { plan_id: parsed.data.planId, user_id: user.id };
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
