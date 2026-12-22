import { NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "private, no-store" };

/**
 * Opens the Stripe customer portal for the member: cancel, change the payment method, see invoices.
 * With { "action": "cancel" } it opens the cancellation directly. Unlike the portal itself, which only offers a
 * link back, Stripe then returns the member to Gymora once the cancellation is confirmed.
 */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const cancel = ((await request.json().catch(() => null)) as { action?: unknown } | null)?.action === "cancel";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Die Abo-Verwaltung ist noch nicht eingerichtet." }, { status: 503, headers: noStore });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers: noStore });
    // The newest membership that Stripe knows, also an ended one: its invoices stay visible in the portal.
    const { data: membership, error } = await supabase.from("memberships").select("stripe_customer_id,stripe_subscription_id").eq("user_id", user.id)
      .not("stripe_customer_id", "is", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return NextResponse.json({ error: "Mitgliedschaft konnte nicht geprüft werden." }, { status: 503, headers: noStore });
    const { stripe_customer_id: customer, stripe_subscription_id: subscription } = (membership ?? {}) as { stripe_customer_id?: string | null; stripe_subscription_id?: string | null };
    if (!customer) return NextResponse.json({ error: "Für dein Konto gibt es kein Abo bei Stripe, das du hier verwalten kannst." }, { status: 404, headers: noStore });
    // The card with the subscription is on the profile page.
    const profile = `${appUrl.replace(/\/+$/, "")}/member/profile`;
    const sessions = getStripe().billingPortal.sessions;
    const general = { customer, return_url: `${profile}#abo`, locale: "de" as const };
    if (cancel && subscription) {
      try {
        const session = await sessions.create({ ...general, flow_data: { type: "subscription_cancel", subscription_cancel: { subscription }, after_completion: { type: "redirect", redirect: { return_url: `${profile}?membership=ending` } } } });
        return NextResponse.json({ url: session.url }, { headers: noStore });
      } catch (failure) {
        // Stripe refuses this flow e.g. for a subscription that is already cancelled: the general portal shows its state.
        console.warn("billing.cancel_flow_failed", { code: (failure as { code?: string } | null)?.code });
      }
    }
    const session = await sessions.create(general);
    return NextResponse.json({ url: session.url }, { headers: noStore });
  } catch (failure) {
    // Without a saved portal configuration (Stripe Dashboard → Einstellungen → Kundenportal) Stripe refuses the session.
    console.error("billing.portal_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return NextResponse.json({ error: "Die Abo-Verwaltung ist gerade nicht erreichbar. Bitte versuche es später erneut." }, { status: 503, headers: noStore });
  }
}
