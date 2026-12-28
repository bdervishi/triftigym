import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { memberVatPercent } from "@/lib/camera/vat";
import { salesOpen } from "@/lib/sales";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";

export const dynamic = "force-dynamic";

type MembershipRow = { status: string; current_period_end: string | null; cancel_at?: string | null; stripe_customer_id: string | null; membership_plans: { name: string } | Array<{ name: string }> | null };
type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;
const currentMembership = (supabase: Client, userId: string, withCancelAt: boolean) => supabase.from("memberships")
  .select(withCancelAt ? "status,current_period_end,cancel_at,stripe_customer_id,membership_plans(name)" : "status,current_period_end,stripe_customer_id,membership_plans(name)")
  .eq("user_id", userId).in("status", [...CURRENT_MEMBERSHIP_STATUSES]).order("started_at", { ascending: false }).limit(1).maybeSingle();

/** Bookable plans (active and linked to Stripe) plus the member's current membership, if any. */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const [plans, membership, open] = await Promise.all([
      supabase.from("membership_plans").select("id,name,description,price,currency,reward_per_visit,max_reward,minimum_session_minutes").eq("active", true).not("stripe_price_id", "is", null).order("price"),
      currentMembership(supabase, user.id, true),
      salesOpen(supabase),
    ]);
    // Before migration 0027 the cancel_at column does not exist yet: read the membership without it.
    const membershipResult = membership.error?.code === "42703" ? await currentMembership(supabase, user.id, false) : membership;
    if (plans.error || membershipResult.error || open === null) return NextResponse.json({ error: "Tarife konnten nicht geladen werden." }, { status: 503 });
    const current = membershipResult.data as MembershipRow | null;
    const plan = current ? (Array.isArray(current.membership_plans) ? current.membership_plans[0] : current.membership_plans) : null;
    return NextResponse.json({
      plans: open ? plans.data ?? [] : [], salesOpen: open, vatPercent: memberVatPercent(),
      membership: current ? {
        status: current.status, currentPeriodEnd: current.current_period_end, planName: plan?.name ?? null,
        cancelAt: current.cancel_at ?? null,
        // Only Stripe subscriptions can be managed in the portal (a review account's membership has none).
        manageable: Boolean(current.stripe_customer_id),
      } : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Datenbank nicht verfügbar." }, { status: 503 }); }
}
