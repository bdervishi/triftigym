import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, { cookies: { getAll: () => request.cookies.getAll(), setAll: (cookies) => { cookies.forEach(({ name, value, options }) => request.cookies.set(name, value)); response = NextResponse.next({ request }); cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options)); } } });
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  // Supabase did not answer: that says nothing about the person. The layout checks again and shows a retry page.
  if (!user && userError && isAuthRetryableFetchError(userError)) return response;
  if (!user) { const loginUrl = new URL("/login", request.url); loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search); return NextResponse.redirect(loginUrl); }
  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError) return response;
  if (path.startsWith("/admin") && profile?.role !== "platform_admin") return NextResponse.redirect(new URL("/member", request.url));
  if (path.startsWith("/gym") && !["platform_admin", "gym_owner", "gym_manager"].includes(profile?.role ?? "")) return NextResponse.redirect(new URL("/member", request.url));
  return response;
}

// /installateur only needs a session here; its layout checks the installer membership (lib/auth.ts requireInstaller).
export const config = { matcher: ["/member/:path*", "/gym/:path*", "/admin/:path*", "/installateur/:path*"] };
