import type { Metadata } from "next";
import { AuthLayout, MemberPass, StudioSteps } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { authContext } from "@/lib/auth-context";

export const metadata: Metadata = { title: "Anmelden", description: "Melde dich bei Gymora an." };

/** /login?mode=reset opens the reset form, ?error=callback comes from an expired or used e-mail link. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = authContext(await searchParams);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return <AuthLayout aside={context.purpose === "studio" ? <StudioSteps /> : <MemberPass />}><LoginForm {...context} configured={configured} /></AuthLayout>;
}
