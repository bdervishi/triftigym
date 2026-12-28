import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PartnerOnboarding } from "@/components/partner-onboarding";
import { SiteHeader } from "@/components/site-header";
export const dynamic="force-dynamic";
export default async function Page(){
  const db=await createServerSupabaseClient();
  const {data:{user}}=await db.auth.getUser();
  const result=user?await db.from("partner_applications").select("id,gym_name,status").eq("applicant_id",user.id).maybeSingle():null;
  const application=result?.data;
  return <div className="marketing-site"><SiteHeader/><main className="editorial-section partner-form-section"><div><p className="sport-kicker">PARTNER WERDEN</p><h1>Dein Gym.<br/>Dein Partnerzugang.</h1><p>Erstelle dein Konto, bestätige deine E-Mail und reiche deinen Standort zur Prüfung ein.</p><p>Der Zugang zu deinem Gym-Portal folgt nach Freigabe durch Gymora.</p></div>
    {!user?<section className="partner-form"><h2>Mit deinem Konto starten</h2><p>Verwende deine geschäftliche E-Mail-Adresse.</p><Link className="button button-lime" href="/registrieren?next=%2Fpartners%2Fonboarding">Konto erstellen</Link><Link className="text-action" href="/login?next=%2Fpartners%2Fonboarding">Schon ein Konto? Anmelden</Link></section>:result?.error?<p role="alert">Dein Anfragestatus konnte nicht geladen werden. Bitte lade die Seite erneut.</p>:application?<section className="partner-form"><h2>{application.gym_name}</h2><p>Status: {({new:"Eingereicht",reviewing:"In Prüfung",accepted:"Freigegeben",rejected:"Abgelehnt"} as Record<string,string>)[application.status]}</p><p>Referenz: {application.id}</p>{application.status==="accepted"?<Link className="button button-lime" href="/gym">Partnerportal öffnen</Link>:<p>Für Ergänzungen zu deiner Anfrage kontaktiere bitte Gymora. Eine erneute Einreichung erzeugt kein zweites Gym.</p>}</section>:<PartnerOnboarding/>}
  </main></div>;
}
