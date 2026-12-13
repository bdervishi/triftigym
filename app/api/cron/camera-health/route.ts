import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

// Camera health check, called every 15 minutes by .github/workflows/camera-health.yml with
// "Authorization: Bearer $CRON_SECRET". Opens an alert for every enabled camera that has not reported for
// 30 minutes, resolves alerts of cameras that are back, and e-mails the studio owners once per new alert
// through the Resend REST API when RESEND_API_KEY and CAMERA_ALERT_FROM are set. Without them the alerts
// only show in the portal (/gym/kameras and /admin/kamera-auftraege).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OFFLINE_MINUTES = 30;
type Pending = { alert_id: string; gym_name: string; camera_name: string; last_seen_at: string | null; emails: string[] };

function authorised(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function sendMail(alert: Pending, appUrl: string | undefined) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CAMERA_ALERT_FROM;
  if (!key || !from || !alert.emails.length) return false;
  const since = alert.last_seen_at ? new Date(alert.last_seen_at).toLocaleString("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }) : "unbekannt";
  const link = appUrl ? `${appUrl.replace(/\/+$/, "")}/gym/kameras` : "";
  const text = [
    `Hallo,`, ``,
    `die Kamera „${alert.camera_name}“ in ${alert.gym_name} meldet sich seit mehr als ${OFFLINE_MINUTES} Minuten nicht mehr (zuletzt gesehen: ${since}).`,
    `Bitte prüfe Strom und Netzwerk des Mini-PCs und der Kamera. Die Geräte-Ampel zeigt für diesen Bereich so lange keine Live-Daten.`,
    ...(link ? [``, `Details: ${link}`] : []),
    ``, `Gymora`,
  ].join("\n");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: alert.emails, subject: `Kamera offline: ${alert.camera_name} (${alert.gym_name})`, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error("camera.alert_mail_failed", { status: response.status });
    return response.ok;
  } catch (error) {
    console.error("camera.alert_mail_failed", { message: error instanceof Error ? error.message : "unknown" });
    return false;
  }
}

async function run(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase.rpc("sync_camera_alerts", { p_minutes: OFFLINE_MINUTES });
    if (error) {
      if (["42883", "PGRST202"].includes(error.code ?? "")) return NextResponse.json({ error: "phase2_not_installed" }, { status: 503 });
      throw new Error(error.message);
    }
    const result = (data ?? {}) as { resolved?: number; opened?: number; pending?: Pending[] };
    let emailed = 0;
    // Each pending alert is notified once: with an e-mail when it is configured and worked, otherwise portal only.
    for (const alert of result.pending ?? []) {
      const sent = await sendMail(alert, process.env.NEXT_PUBLIC_APP_URL);
      if (sent) emailed += 1;
      const marked = await supabase.rpc("mark_camera_alert_notified", { p_alert_id: alert.alert_id, p_email_sent: sent });
      if (marked.error) console.error("camera.alert_mark_failed", marked.error.message);
    }
    return NextResponse.json({ ok: true, resolved: result.resolved ?? 0, opened: result.opened ?? 0, notified: (result.pending ?? []).length, emailed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("camera.health_failed", { message: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: "camera_health_failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
