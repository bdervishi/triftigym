import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterScreen } from "@/components/auth/register-screen";
import { authContext } from "@/lib/auth-context";
import { isDemoMode } from "@/lib/demo/mode";
import { salesOpenPublic } from "@/lib/sales";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Konto erstellen", description: "Erstelle dein kostenloses Konto bei Gymora.", path: "/registrieren", preview: "start", previewAlt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." });

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (isDemoMode) redirect("/login");
  const { next, purpose } = authContext(await searchParams);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return <RegisterScreen next={next} purpose={purpose} configured={configured} salesOpen={purpose === "studio" || await salesOpenPublic()} />;
}
