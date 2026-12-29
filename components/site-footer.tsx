import Link from "next/link";
import { Brand } from "@/components/brand";
import { isDemoMode } from "@/lib/demo/mode";

const LINKS: [string, [string, string][]][] = [
  ["Für dich", [["Warteliste", "/warteliste"], ["Was kostet dich ein Training?", "/rechner"], ["Beispiel-Rundgang", "/rundgang/beispiel"], ["Anmelden", "/login"]]],
  ["Für Studios", [["Partner werden", "/partners"], ["Studio anmelden", "/partners/onboarding"], ["Anleitung", "/partners/anleitung"]]],
  ["Rechtliches", [["AGB", "/agb"], ["Datenschutz", "/privacy"], ["Impressum", "/impressum"]]],
];

export function SiteFooter() {
  return <footer className="hm-foot"><Brand />
    {LINKS.map(([title, links]) => <nav key={title} aria-label={title}><b>{title}</b>{links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</nav>)}
    <p>© {new Date().getFullYear()} Gymora, ein Angebot der Trifti GmbH, Schweiz. Alle Bilder zeigen ein erfundenes Studio und sind am Computer erzeugt.{isDemoMode && " Entwicklungsvorschau."}</p></footer>;
}
