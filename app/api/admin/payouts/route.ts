import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { readMonthMoney } from "@/lib/payouts";

export const runtime = "nodejs";
export const maxDuration = 60;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("close"), month, expectedTotal: z.number().min(0) }).strict(),
  z.object({ action: z.literal("reopen"), month }).strict(),
  z.object({ action: z.literal("paid"), payoutId: z.guid(), paid: z.boolean() }).strict(),
  z.object({ action: z.literal("settings"), poolPercent: z.number().min(0).max(100).multipleOf(0.01), visitAmount: z.number().min(0).max(1000).multipleOf(0.01) }).strict(),
]);
type Overview = { settings: unknown; runs: unknown[]; next: { month: string; from: number; to: number; complete: boolean } | null };
type DbError = { code?: string; message?: string };

const raised: Record<string, string> = {
  figures_changed: "Seit der Vorschau haben sich Besuche oder Zahlungen geändert. Bitte die neuen Zahlen prüfen und nochmals abschliessen.",
  not_the_next_month: "Dieser Monat ist nicht an der Reihe oder schon abgeschlossen. Bitte neu laden.",
  month_not_over: "Der Monat läuft noch. Abschliessen geht ab dem ersten Tag des Folgemonats.",
  not_the_latest_month: "Nur der zuletzt abgeschlossene Monat lässt sich zurücknehmen.",
  already_paid: "In diesem Monat ist schon eine Auszahlung als überwiesen markiert.",
  payout_not_open: "Diese Auszahlung wurde inzwischen geändert. Bitte neu laden.",
};
function failure(error: DbError) {
  if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ error: "Die Studio-Abrechnung wird nach dem Einspielen von Migration 0035 verfügbar." }, { status: 503 });
  if (error.code === "42501") return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
  const text = raised[error.message ?? ""];
  if (text) return NextResponse.json({ error: text }, { status: 409 });
  console.error("payouts.database_failed", { code: error.code });
  return NextResponse.json({ error: "Die Abrechnung ist gerade nicht erreichbar." }, { status: 503 });
}

/** The signed-in platform admin's id, or the refusal to send back. */
async function requireAdmin(): Promise<string | NextResponse> {
  const db = await createServerSupabaseClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  return profile?.role === "platform_admin" ? user.id : NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
}

/** Settings, closed months and a live preview of the next month. */
export async function GET() {
  try {
    const admin = await requireAdmin();
    if (typeof admin !== "string") return admin;
    const db = createAdminSupabaseClient();
    const { data, error } = await db.rpc("payout_overview");
    if (error) return failure(error);
    const { settings, runs, next } = data as Overview;
    let preview: unknown = null;
    let previewError = "";
    if (next) {
      try {
        const money = await readMonthMoney(getStripe(), next.from, next.to);
        const calculation = await db.rpc("payout_calculation", { p_month: next.month, p_money: money });
        if (calculation.error) return failure(calculation.error);
        preview = { ...calculation.data, complete: next.complete };
      } catch (error) {
        console.error("payouts.stripe_failed", { message: error instanceof Error ? error.message : "unknown" });
        previewError = "Die Zahlungen liessen sich nicht aus Stripe lesen. Ohne sie gibt es keine Vorschau und keinen Abschluss.";
      }
    }
    return NextResponse.json({ settings, runs, preview, previewError }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Die Abrechnung ist gerade nicht erreichbar." }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte prüfe die Angaben." }, { status: 400 });
  try {
    const admin = await requireAdmin();
    if (typeof admin !== "string") return admin;
    const db = createAdminSupabaseClient();
    const body = parsed.data;
    let error: DbError | null;
    if (body.action === "close") {
      const overview = await db.rpc("payout_overview");
      if (overview.error) return failure(overview.error);
      const next = (overview.data as Overview).next;
      if (!next || next.month !== body.month) return failure({ message: "not_the_next_month" });
      if (!next.complete) return failure({ message: "month_not_over" });
      // The money is read again here; the browser only confirms the total it showed.
      const money = await readMonthMoney(getStripe(), next.from, next.to);
      ({ error } = await db.rpc("close_payout_month", { p_admin: admin, p_month: body.month, p_money: money, p_expected_total: body.expectedTotal }));
    } else if (body.action === "reopen") ({ error } = await db.rpc("reopen_payout_month", { p_admin: admin, p_month: body.month }));
    else if (body.action === "paid") ({ error } = await db.rpc("set_gym_payout_paid", { p_admin: admin, p_payout: body.payoutId, p_paid: body.paid }));
    else ({ error } = await db.rpc("set_payout_settings", { p_admin: admin, p_pool_percent: body.poolPercent, p_visit_amount: body.visitAmount }));
    return error ? failure(error) : NextResponse.json({ ok: true });
  } catch (error) {
    console.error("payouts.action_failed", { message: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: "Das hat nicht geklappt. Es wurde nichts geändert." }, { status: 503 });
  }
}
