import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Film } from "@/components/marketing/film";
import { SiteHeader } from "@/components/site-header";
import { WaitlistForm } from "@/components/waitlist";
import { waitlistSource } from "@/lib/domain/origin";
import "./waitlist.css";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Warteliste Zürich", description: "Gymora startet in Zürich: ein Fitness-Abo für mehrere Studios, mit Guthaben für jedes gültige Training. Trag dich ein und nenne dein Wunschstudio.", path: "/warteliste", preview: "warteliste", previewAlt: "Wo willst du trainieren? Trainingsfläche eines erfundenen Beispielstudios.", shareTitle: "Wo willst du in Zürich trainieren?" });

export default async function WaitlistPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { von, plz } = await searchParams, source = waitlistSource(von), place = /^[1-9]\d{3}$/.test(String(plz)) ? String(plz) : "";
  return <div className="marketing-site wz-site"><SiteHeader /><main>
    <WaitlistForm source={source} place={place}>
      <h1>Sag uns, wo du trainieren willst</h1>
      <p>Gymora wird ein Fitness-Abo für mehrere Studios in Zürich. Für jedes gültige Training bekommst du Guthaben auf deine nächste Rechnung.</p>
      <p><b>Noch ist kein Studio dabei.</b> Deine Stimme entscheidet mit, wo wir zuerst anfragen.</p>
    </WaitlistForm>
    <section className="wz-how"><h2>So geht es weiter</h2><ol>
      <li><b>Du bestätigst deine E-Mail</b><span>Ein Klick auf den Link in der Nachricht, dann zählt dein Eintrag.</span></li>
      <li><b>Wir fragen bei Studios an</b><span>Zuerst dort, wo sich die meisten von euch eines wünschen.</span></li>
      <li><b>Du hörst vom Start</b><span>Höchstens eine E-Mail pro Monat. Abmelden kannst du dich in jeder davon.</span></li>
    </ol></section>
    <Film name="wunsch" title="Dein Wunsch zählt mit"><p>Jeder Wunsch wickelt eine Runde Faden auf die Spule seines Quartiers. Wo am meisten zusammenkommt, fragen wir zuerst an.</p></Film>
    <section className="wz-look">
      <Image src="/szenen/flaeche.webp" alt="Trainingsfläche des Beispielstudios mit Hanteln, Racks und Kunstrasenbahn" width={2000} height={940} sizes="(max-width: 1240px) 100vw, 1180px" />
      <div><h2>Schau dich im Beispielstudio um</h2><p>Ein Rundgang durch sechs Räume. Das Studio ist erfunden und am Computer erzeugt.</p>
        <Link className="wz-submit" href={`/rundgang/beispiel?von=${source}`}>Rundgang starten <ArrowRight size={18} aria-hidden="true" /></Link></div>
    </section>
    <section className="wz-cost"><p>Was kostet dich ein Training heute?</p><Link href={`/rechner?von=${source}`}>Ausrechnen <ArrowRight size={18} aria-hidden="true" /></Link></section>
  </main><footer className="wz-foot"><Link href="/agb">AGB</Link><Link href="/privacy">Datenschutz</Link><Link href="/impressum">Impressum</Link></footer></div>;
}
