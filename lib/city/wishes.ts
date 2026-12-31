import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { MIN_WISHES } from "./places";

/** How many confirmed entries of the waiting list name this postal code. Only a number leaves the database, and none below the limit. */
export async function quarterWishes(code: string): Promise<number | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { count, error } = await createAdminSupabaseClient().from("waitlist_entries").select("id", { count: "exact", head: true }).eq("postal_code", code).not("confirmed_at", "is", null);
    if (error) throw new Error(error.code);
    return (count ?? 0) >= MIN_WISHES ? count : null;
  } catch (failure) { console.error("city.wishes_failed", { message: failure instanceof Error ? failure.message : "unknown" }); return null; }
}
