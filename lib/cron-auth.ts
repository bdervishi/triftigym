import { timingSafeEqual } from "node:crypto";

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };

/** True for "Authorization: Bearer <CRON_SECRET>" with a secret of at least 16 characters. */
export function cronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Null when a regular job may run: called by the database timer (one-time code, migration 0036) or with CRON_SECRET. */
export async function refuseCron(request: Request, job: "camera-health" | "member-mails", database: () => Rpc): Promise<{ status: number; error: string } | null> {
  const code = request.headers.get("x-gymora-timer");
  if (code !== null) {
    if (!/^[0-9a-f]{48}$/.test(code)) return { status: 401, error: "unauthorized" };
    try {
      const { data, error } = await database().rpc("claim_app_timer_call", { p_job: job, p_code: code });
      if (error) console.error("cron.timer_check_failed", { message: error.message });
      return !error && data === true ? null : { status: 401, error: "unauthorized" };
    } catch { return { status: 503, error: "database_unavailable" }; }
  }
  if (!process.env.CRON_SECRET) return { status: 503, error: "cron_not_configured" };
  return cronAuthorised(request) ? null : { status: 401, error: "unauthorized" };
}
