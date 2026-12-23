import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CURRENT_MEMBERSHIP_STATUSES } from "@/lib/domain/billing";
import { fetchAll } from "@/lib/portal/fetch-all";

type Supabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;
const DAY = 86_400_000;
const isoDaysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

async function adminSummary(db: Supabase) {
  const since = isoDaysAgo(30);
  const [gyms, accounts, members, memberships, checkins, rewards, fraud, applications, audit, billing] = await Promise.all([
    fetchAll((from, to) => db.from("gyms").select("id,name,city,status").order("id").range(from, to), 2000),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "member"),
    fetchAll((from, to) => db.from("memberships").select("id,status,membership_plans(price,currency)").in("status", [...CURRENT_MEMBERSHIP_STATUSES]).order("id").range(from, to), 20000),
    fetchAll((from, to) => db.from("checkins").select("checked_in_at,status,gym_id,duration_minutes").gte("checked_in_at", since).order("checked_in_at", { ascending: false }).order("id").range(from, to), 20000),
    fetchAll((from, to) => db.from("rewards").select("amount,status,reward_date").gte("reward_date", since.slice(0, 10)).order("id").range(from, to), 20000),
    db.from("fraud_events").select("id", { count: "exact", head: true }).in("status", ["open", "reviewing"]),
    db.from("partner_applications").select("id,gym_name,contact_name,city,status,created_at").in("status", ["new", "reviewing"]).order("created_at", { ascending: false }).limit(6),
    db.from("audit_logs").select("id,action,entity_type,created_at,profiles(full_name)").order("created_at", { ascending: false }).limit(8),
    db.rpc("open_billing_problems"),
  ]);
  const failed = [gyms, accounts, members, memberships, checkins, rewards, fraud, applications, audit].find(result => result.error);
  if (failed) throw new Error("summary_query_failed");
  // Before migration 0038 the check does not exist; it must never take the overview down.
  if (billing.error && !["42883", "PGRST202"].includes(billing.error.code ?? "")) console.error("summary.billing_problems_failed", { code: billing.error.code });
  return {
    billingProblems: Array.isArray(billing.data) ? billing.data : [],
    gyms: gyms.data ?? [], accountCount: accounts.count ?? 0, memberCount: members.count ?? 0,
    memberships: memberships.data ?? [], checkins: checkins.data ?? [], rewards: rewards.data ?? [],
    openFraud: fraud.count ?? 0, applications: applications.data ?? [], audit: audit.data ?? [],
  };
}

async function gymSummary(db: Supabase, userId: string, isAdmin: boolean) {
  const [{ data: owned, error: ownedError }, { data: staff, error: staffError }] = await Promise.all([
    db.from("gyms").select("id").eq("owner_id", userId),
    db.from("gym_staff").select("gym_id").eq("user_id", userId),
  ]);
  if (ownedError || staffError) throw new Error("tenant_query_failed");
  const ids = [...new Set([...(owned ?? []).map(row => row.id), ...(staff ?? []).map(row => row.gym_id)])];
  let gymsQuery = db.from("gyms").select("id,name,city,status");
  const since = isoDaysAgo(30);
  const checkinQuery = (from: number, to: number) => {
    const query = db.from("checkins").select("id,checked_in_at,checked_out_at,status,duration_minutes,user_id,gym_id,gym_locations(name)").gte("checked_in_at", since);
    return (isAdmin ? query : query.in("gym_id", ids)).order("checked_in_at", { ascending: false }).order("id").range(from, to);
  };
  let payoutQuery = db.from("gym_payouts").select("id,period_start,period_end,amount,currency,status,gym_id").order("period_start", { ascending: false }).limit(6);
  if (!isAdmin) { gymsQuery = gymsQuery.in("id", ids); payoutQuery = payoutQuery.in("gym_id", ids); }
  const [gyms, checkins, payouts] = await Promise.all([gymsQuery, fetchAll(checkinQuery, 20000), payoutQuery]);
  if (gyms.error || checkins.error || payouts.error) throw new Error("summary_query_failed");
  return { gyms: gyms.data ?? [], checkins: checkins.data ?? [], payouts: payouts.data ?? [] };
}

const MEMBERSHIP_COLUMNS = "id,status,current_period_end,membership_plans(name,price,currency,reward_per_visit,max_reward,minimum_session_minutes)";
const latestMembership = (db: Supabase, userId: string, columns: string) => db.from("memberships").select(columns).eq("user_id", userId).order("created_at", { ascending: false }).limit(1);

async function memberSummary(db: Supabase, userId: string) {
  const [profile, withCancelAt, rewards, checkins, wallet] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    latestMembership(db, userId, MEMBERSHIP_COLUMNS.replace("current_period_end,", "current_period_end,cancel_at,")),
    db.from("rewards").select("amount,currency,status,reward_date").eq("user_id", userId).order("reward_date", { ascending: false }).limit(1000),
    db.from("checkins").select("id,checked_in_at,checked_out_at,status,duration_minutes,gyms(name,city)").eq("user_id", userId).order("checked_in_at", { ascending: false }).limit(60),
    db.rpc("my_reward_wallet"),
  ]);
  // Before migration 0027 there is no cancel_at column: read the membership without it.
  const membership = withCancelAt.error?.code === "42703" ? await latestMembership(db, userId, MEMBERSHIP_COLUMNS) : withCancelAt;
  if (profile.error || membership.error || rewards.error || checkins.error) throw new Error("summary_query_failed");
  // Before migration 0029 there is no wallet function: the app then shows the sum of released rewards.
  if (wallet.error && !["42883", "PGRST202"].includes(wallet.error.code ?? "")) throw new Error("summary_query_failed");
  return { name: profile.data?.full_name ?? "", wallet: wallet.data ?? null, membership: membership.data?.[0] ?? null, rewards: rewards.data ?? [], checkins: checkins.data ?? [] };
}

export async function GET(request: Request) {
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
    const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
    const role = profile?.role ?? "member";
    const area = new URL(request.url).searchParams.get("area");
    let body: unknown;
    if (area === "admin") {
      if (role !== "platform_admin") return NextResponse.json({ error: "Kein Zugriff auf diesen Bereich." }, { status: 403 });
      body = await adminSummary(db);
    } else if (area === "gym") {
      if (!["gym_owner", "gym_manager", "platform_admin"].includes(role)) return NextResponse.json({ error: "Kein Zugriff auf diesen Bereich." }, { status: 403 });
      body = await gymSummary(db, user.id, role === "platform_admin");
    } else if (area === "member") {
      body = await memberSummary(db, user.id);
    } else return NextResponse.json({ error: "Dieser Bereich existiert nicht." }, { status: 404 });
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Die Übersicht konnte nicht geladen werden. Bitte später erneut versuchen." }, { status: 503 });
  }
}
