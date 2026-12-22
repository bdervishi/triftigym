import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { stripePriceFailure, stripePriceMismatch } from "@/lib/domain/billing";

const schema = z.object({ planId: z.guid(), stripePriceId: z.string().trim().regex(/^price_[A-Za-z0-9]{8,100}$/) }).strict();

/** Links a plan to a verified monthly Stripe price, which makes it bookable for members. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
    const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bitte eine Stripe-Preis-ID im Format price_… angeben." }, { status: 400 });
    if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Stripe ist noch nicht eingerichtet (STRIPE_SECRET_KEY fehlt)." }, { status: 503 });
    const { data: plan, error: planError } = await db.from("membership_plans").select("price,currency,stripe_price_id").eq("id", parsed.data.planId).maybeSingle();
    if (planError) return NextResponse.json({ error: "Tarif konnte nicht geladen werden." }, { status: 503 });
    if (!plan) return NextResponse.json({ error: "Tarif nicht gefunden." }, { status: 404 });
    if (plan.stripe_price_id && plan.stripe_price_id !== parsed.data.stripePriceId) return NextResponse.json({ error: "Dieser Tarif ist bereits mit einem anderen Stripe-Preis verknüpft." }, { status: 409 });
    let price;
    try { price = await getStripe().prices.retrieve(parsed.data.stripePriceId); }
    catch (failure) {
      const { type, code, statusCode } = (failure ?? {}) as { type?: string; code?: string; statusCode?: number };
      console.error("plans.stripe_price_failed", { type, code, statusCode });
      return NextResponse.json({ error: stripePriceFailure(failure) }, { status: 422 });
    }
    const mismatch = stripePriceMismatch(price, plan);
    if (mismatch) return NextResponse.json({ error: mismatch }, { status: 422 });
    const { error } = await db.rpc("admin_link_stripe_price", { p_plan_id: parsed.data.planId, p_price_id: parsed.data.stripePriceId });
    if (error) return NextResponse.json({ error: error.code === "23505" ? "Dieser Stripe-Preis ist bereits einem anderen Tarif zugeordnet." : "Verknüpfung nicht möglich." }, { status: 409 });
    return NextResponse.json({ saved: true });
  } catch { return NextResponse.json({ error: "Verknüpfung konnte nicht bestätigt werden." }, { status: 503 }); }
}
