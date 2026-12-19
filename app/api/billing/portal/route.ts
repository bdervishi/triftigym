import { NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "private, no-store" };

/** Opens the Stripe customer portal for the member: cancel, change the payment method, see invoices. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Die Abo-Verwaltung ist noch nicht eingerichtet." }, { status: 503, headers: noStore });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers: noStore });
    // The newest membership that Stripe knows, also an ended one: its invoices stay visible in the portal.
    const { data: membership, error } = await supabase.from("memberships").select("stripe_customer_id").eq("user_id", user.id)
      .not("stripe_customer_id", "is", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return NextResponse.json({ error: "Mitgliedschaft konnte nicht geprüft werden." }, { status: 503, headers: noStore });
    const customer = (membership as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
    if (!customer) return NextResponse.json({ error: "Für dein Konto gibt es kein Abo bei Stripe, das du hier verwalten kannst." }, { status: 404, headers: noStore });
    const session = await getStripe().billingPortal.sessions.create({ customer, return_url: `${appUrl.replace(/\/+$/, "")}/member`, locale: "de" });
    return NextResponse.json({ url: session.url }, { headers: noStore });
  } catch (failure) {
    // Without a saved portal configuration (Stripe Dashboard → Einstellungen → Kundenportal) Stripe refuses the session.
    console.error("billing.portal_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return NextResponse.json({ error: "Die Abo-Verwaltung ist gerade nicht erreichbar. Bitte versuche es später erneut." }, { status: 503, headers: noStore });
  }
}
