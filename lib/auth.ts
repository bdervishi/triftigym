import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
export async function requirePortalRole(area: "member" | "gym" | "admin") {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect("/login?error=configuration");
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  // No answer is not "no access": app/error.tsx tries again instead of sending an admin or a studio display away.
  if (!user && userError && isAuthRetryableFetchError(userError)) throw new Error("auth_unavailable");
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError) throw new Error("profile_unavailable");
  if (area === "admin" && profile?.role !== "platform_admin") redirect("/member");
  if (area === "gym" && !["gym_owner", "gym_manager", "platform_admin"].includes(profile?.role ?? "")) redirect("/member");
  return profile?.role ?? "member";
}

/** Installer area: platform admins and members of an active installer company (migration 0021). */
export async function requireInstaller() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect("/login?error=configuration");
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/installateur");
  const [{ data: profile }, { data: installer }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).single(),
    supabase.rpc("is_installer"),
  ]);
  if (profile?.role === "platform_admin") return { admin: true };
  if (installer === true) return { admin: false };
  redirect("/member");
}
