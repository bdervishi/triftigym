import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Alert } from "@/components/auth/auth-fields";
import { PartnerOnboarding, PartnerStatus, PartnerWelcome, type PartnerApplication } from "@/components/partner-onboarding";
import { SiteHeader } from "@/components/site-header";
import "@/components/auth/auth.css";
import "./onboarding.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Studio anmelden", description: "Bring dein Studio zu Gymora: Konto erstellen, Standort einreichen und nach der Freigabe das Studio-Portal nutzen." };

export default async function Page() {
  const db = await createServerSupabaseClient();
  const { data: { user } } = await db.auth.getUser();
  const result = user ? await db.from("partner_applications").select("id,gym_name,status").eq("applicant_id", user.id).maybeSingle() : null;
  const application = result?.data as PartnerApplication | null | undefined;
  return <div className="marketing-site po-site"><SiteHeader /><main className="po">
    {!user ? <PartnerWelcome /> : result?.error ? <div className="po-main"><div className="po-body"><Alert>Dein Anfragestatus konnte nicht geladen werden. Bitte lade die Seite neu.</Alert></div></div> : application ? <PartnerStatus application={application} /> : <PartnerOnboarding />}
  </main></div>;
}
