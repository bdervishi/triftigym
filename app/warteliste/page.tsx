import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { WaitlistForm } from "@/components/waitlist";
import { waitlistSource } from "@/lib/schemas/waitlist";
import "./waitlist.css";

export const metadata: Metadata = { title: "Warteliste Zürich", description: "Gymora startet in Zürich: ein Fitness-Abo für mehrere Studios, mit Guthaben für jedes gültige Training. Trag dich ein und nenne dein Wunschstudio." };

export default async function WaitlistPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const source = waitlistSource((await searchParams).von);
  return <div className="marketing-site"><SiteHeader /><main className="wl"><div className="wl-split">
    <div><p className="sport-kicker">START IN ZÜRICH</p><h1>Sag uns, wo du trainieren willst</h1>
      <p>Gymora wird ein Fitness-Abo für mehrere Studios. Für jedes gültige Training bekommst du Guthaben auf deine nächste Rechnung.</p>
      <p><b>Noch ist kein Studio dabei.</b> Wir sprechen zuerst dort vor, wo sich die meisten von euch ein Studio wünschen.</p>
      <ul className="wl-facts"><li><Check size={20} aria-hidden="true" /><span>Kostenlos und unverbindlich, ohne Konto</span></li><li><Check size={20} aria-hidden="true" /><span>Höchstens eine E-Mail pro Monat</span></li><li><Check size={20} aria-hidden="true" /><span>Jederzeit wieder abgemeldet, über den Link in jeder E-Mail</span></li></ul>
      <div className="wl-actions"><Link className="text-action" href={`/rechner?von=${source}`}>Was kostet dich ein Training heute?</Link></div></div>
    <WaitlistForm source={source} />
  </div></main></div>;
}
