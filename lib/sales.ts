import { createClient } from "@supabase/supabase-js";

type Reader = { from: (table: "launch_settings") => { select: (columns: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: { code?: string } | null }> } } };

/** Is the sale of new subscriptions switched on (Admin > Warteliste)? null when that cannot be read right now. */
export async function salesOpen(client: unknown): Promise<boolean | null> {
  const { data, error } = await (client as Reader).from("launch_settings").select("sales_open").maybeSingle();
  // Before migration 0042 there is no switch yet: nothing is sold without a studio.
  if (error) return error.code === "42P01" || error.code === "PGRST205" ? false : null;
  return (data as { sales_open?: boolean } | null)?.sales_open === true;
}

/** For public pages without a login. When in doubt they show the waiting list. */
export async function salesOpenPublic() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }) } });
    return (await salesOpen(client)) === true;
  } catch { return false; }
}
