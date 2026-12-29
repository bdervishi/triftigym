import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { OPERATOR } from "@/lib/legal";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Impressum", description: "Anbieterin und Kontakt von Gymora.", path: "/impressum", preview: "start", previewAlt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." });

const Missing = ({ children }: { children: string }) => <mark className="legal-missing">[{children}]</mark>;

/** Provider identification (Art. 3 para. 1 lit. s UCA): who is behind the shop and how to reach them. */
export default function ImprintPage() {
  const [street, town] = OPERATOR.address?.split(", ") ?? [];
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section legal-page">
    <p className="sport-kicker">ANBIETERIN</p>
    <h1>Impressum</h1>
    <p>Gymora ist ein Angebot der {OPERATOR.name}.</p>

    <h2>Adresse</h2>
    <p>{OPERATOR.name}<br />{OPERATOR.address ? <>{street}<br />{town}<br />Schweiz</> : <Missing>Anschrift laut Handelsregister</Missing>}</p>

    <h2>Kontakt</h2>
    <p>E-Mail: {OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <Missing>E-Mail-Adresse</Missing>}</p>

    <h2>Registereintrag</h2>
    <p>{OPERATOR.register}<br />Unternehmens-Identifikationsnummer (UID): {OPERATOR.uid}<br />Mehrwertsteuernummer: {OPERATOR.uid} MWST</p>

    <h2>Bildnachweis</h2>
    <p>Die Bilder von Studioräumen auf den öffentlichen Seiten sind am Computer erzeugt und zeigen ein erfundenes Studio.</p>

    <h2>Rechtliches</h2>
    <p>Für Mitgliedschaften gelten die <Link href="/agb">Allgemeinen Geschäftsbedingungen</Link>. Wie wir Personendaten bearbeiten, steht im <Link href="/privacy">Datenschutzhinweis</Link>. Für den Inhalt verlinkter Websites sind deren Betreiber verantwortlich.</p>
  </main></div>;
}
