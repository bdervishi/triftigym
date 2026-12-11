import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
export async function requirePortalRole(area: "member" | "gym" | "admin") {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect("/login?error=configuration");
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (area === "admin" && profile?.role !== "platform_admin") redirect("/member");
  if (area === "gym" && !["gym_owner", "gym_manager", "platform_admin"].includes(profile?.role ?? "")) redirect("/member");
  return profile?.role ?? "member";
}
