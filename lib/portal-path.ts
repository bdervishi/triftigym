import type { SupabaseClient } from "@supabase/supabase-js";

/** The portal a signed-in account lands on: admins, gym teams, installers, everyone else the member app. */
export async function portalPathFor(supabase: SupabaseClient, userId: string) {
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
  const role = profile?.role ?? "";
  if (role === "platform_admin") return "/admin";
  if (role === "gym_owner" || role === "gym_manager") return "/gym";
  // Members of an installer company land in the installer area (is_installer is false or missing otherwise).
  if (role === "member" && (await supabase.rpc("is_installer")).data === true) return "/installateur";
  return "/member";
}
