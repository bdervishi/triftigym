import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { stravaConfig } from "@/lib/strava/config";
import { disconnectStrava } from "@/lib/strava/sync";
import { DELETE_CONFIRMATION, normaliseConfirmation } from "@/lib/account";

// Account deletion for the signed-in member (Google Play and App Store require it in the app).
// GET: what deleting means for this member. DELETE: ends the subscription at period end, disconnects Strava,
// removes personal data (account_delete_member, migration 0025) and soft-deletes the login.
export const runtime = "nodejs";
const NO_STORE = { "Cache-Control": "no-store" };
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

type Status = {
  role: string;
  deleted: boolean;
  open_training: boolean;
  balances: Array<{ currency: string; amount: number }>;
  membership: { stripe_subscription_id: string | null; status: string; current_period_end: string | null } | null;
};

const deleteSchema = z.object({
  confirm: z.string().max(40).transform(normaliseConfirmation).pipe(z.literal(DELETE_CONFIRMATION)),
  forfeit: z.boolean().default(false),
});

async function signedInUser() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

async function loadStatus(admin: ReturnType<typeof createAdminSupabaseClient>, userId: string) {
  const { data, error } = await admin.rpc("account_deletion_status", { p_user: userId });
  if (error) return { missing: MISSING.has(error.code ?? ""), error, status: null };
  return { missing: false, error: null, status: data as Status | null };
}

export async function GET() {
  const { user } = await signedInUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  const admin = createAdminSupabaseClient();
  const { missing, error, status } = await loadStatus(admin, user.id);
  if (missing) return NextResponse.json({ available: false }, { headers: NO_STORE });
  if (error || !status) {
    console.error("account status failed", error);
    return NextResponse.json({ error: "account_failed" }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({
    available: true,
    can_delete: status.role === "member",
    open_training: status.open_training,
    balances: status.balances.map(b => ({ currency: b.currency, amount: Number(b.amount) })),
    membership: status.membership ? { status: status.membership.status, current_period_end: status.membership.current_period_end } : null,
  }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers: NO_STORE });
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "confirmation_required" }, { status: 400, headers: NO_STORE });
  const { supabase, user } = await signedInUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const admin = createAdminSupabaseClient();
  const { missing, error: statusError, status } = await loadStatus(admin, user.id);
  if (missing) return NextResponse.json({ error: "not_available" }, { status: 503, headers: NO_STORE });
  if (statusError || !status) {
    console.error("account status failed", statusError);
    return NextResponse.json({ error: "account_failed" }, { status: 500, headers: NO_STORE });
  }
  if (status.role !== "member") return NextResponse.json({ error: "role_not_supported" }, { status: 403, headers: NO_STORE });
  if (status.balances.length > 0 && !parsed.data.forfeit) return NextResponse.json({ error: "forfeit_required" }, { status: 400, headers: NO_STORE });

  // 1. The subscription runs until the end of the paid period and is not renewed. Without that, nothing is deleted.
  let membershipEndsAt: string | null = null;
  if (!status.deleted && status.membership?.stripe_subscription_id) {
    try {
      const subscription = await getStripe().subscriptions.update(status.membership.stripe_subscription_id, { cancel_at_period_end: true });
      // Older Stripe API versions carry the period on the subscription, newer ones on its items.
      const periods = subscription as unknown as { cancel_at?: number | null; current_period_end?: number; items?: { data?: Array<{ current_period_end?: number }> } };
      const end = periods.cancel_at ?? periods.current_period_end ?? periods.items?.data?.[0]?.current_period_end ?? null;
      membershipEndsAt = end ? new Date(end * 1000).toISOString() : status.membership.current_period_end;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "resource_missing") {
        console.error("account delete: subscription update failed", { code });
        return NextResponse.json({ error: "subscription_failed" }, { status: 502, headers: NO_STORE });
      }
    }
  }

  // 2. Strava: revoke the access at Strava (best effort); the database step deletes the stored tokens either way.
  const config = stravaConfig();
  if (config) await disconnectStrava(user.id, { admin, config }).catch(() => false);

  // 3. Personal data.
  const { data: result, error: deleteError } = await admin.rpc("account_delete_member", { p_user: user.id, p_confirm_forfeit: parsed.data.forfeit });
  if (deleteError) {
    if (deleteError.message?.includes("forfeit_not_confirmed")) return NextResponse.json({ error: "forfeit_required" }, { status: 400, headers: NO_STORE });
    if (deleteError.message?.includes("role_not_supported")) return NextResponse.json({ error: "role_not_supported" }, { status: 403, headers: NO_STORE });
    console.error("account delete failed", deleteError);
    return NextResponse.json({ error: "account_failed" }, { status: 500, headers: NO_STORE });
  }

  // 4. The login: soft delete keeps the auth row the bookkeeping refers to, removes e-mail, identities and sessions.
  const { error: authError } = await admin.auth.admin.deleteUser(user.id, true);
  if (authError) {
    console.error("account delete: login not removed", authError);
    return NextResponse.json({ error: "login_not_removed" }, { status: 500, headers: NO_STORE });
  }
  await supabase.auth.signOut().catch(() => undefined);

  const forfeited = ((result as { forfeited?: Array<{ currency: string; amount: number }> } | null)?.forfeited ?? [])
    .map(f => ({ currency: f.currency, amount: Number(f.amount) }));
  return NextResponse.json({ deleted: true, forfeited, membership_ends_at: membershipEndsAt }, { headers: NO_STORE });
}
