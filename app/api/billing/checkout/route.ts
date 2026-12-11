import { NextResponse } from "next/server";
import { z } from "zod";
import { getStripe } from "@/lib/stripe";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const checkoutSchema = z.object({ planId: z.string().uuid() });
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please select a valid membership plan." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in before starting a membership." }, { status: 401 });
    const { data: plan, error: planError } = await supabase.from("membership_plans").select("stripe_price_id").eq("id", parsed.data.planId).eq("active", true).single();
    if (planError || !plan?.stripe_price_id) return NextResponse.json({ error: "This membership is currently unavailable." }, { status: 409 });
    const session = await getStripe().checkout.sessions.create({ mode: "subscription", line_items: [{ price: plan.stripe_price_id, quantity: 1 }], client_reference_id: user.id, customer_email: user.email, success_url: `${process.env.NEXT_PUBLIC_APP_URL}/member?membership=success`, cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/member?membership=cancelled`, subscription_data: { metadata: { plan_id: parsed.data.planId, user_id: user.id } }, metadata: { plan_id: parsed.data.planId, user_id: user.id } });
    return NextResponse.json({ url: session.url });
  } catch (error) { console.error("billing.checkout_failed", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "We couldn’t start checkout. Please try again." }, { status: 500 }); }
}
