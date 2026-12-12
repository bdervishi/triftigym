import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";

export const dynamic = "force-dynamic";

/** Bookable plans (active and linked to Stripe) plus the member's current membership, if any. */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const [plans, membership] = await Promise.all([
      supabase.from("membership_plans").select("id,name,description,price,currency,reward_per_visit,max_reward,minimum_session_minutes").eq("active", true).not("stripe_price_id", "is", null).order("price"),
      supabase.from("memberships").select("status,current_period_end,membership_plans(name)").eq("user_id", user.id).in("status", [...CURRENT_MEMBERSHIP_STATUSES]).order("started_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (plans.error || membership.error) return NextResponse.json({ error: "Tarife konnten nicht geladen werden." }, { status: 503 });
    const current = membership.data;
    const plan = current ? (Array.isArray(current.membership_plans) ? current.membership_plans[0] : current.membership_plans) : null;
    return NextResponse.json({
      plans: plans.data ?? [],
      membership: current ? { status: current.status, currentPeriodEnd: current.current_period_end, planName: plan?.name ?? null } : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Datenbank nicht verfügbar." }, { status: 503 }); }
}
