import { Brand } from "@/components/brand";
import { OriginLink } from "@/components/origin-link";
import { isDemoMode } from "@/lib/demo/mode";

const LINKS: [string, [string, string][]][] = [
  ["Für dich", [["Warteliste", "/warteliste"], ["Was kostet dich ein Training?", "/rechner"], ["Lauf durch Zürich", "/stadt"], ["Rätsel des Tages", "/spiel"], ["Beispiel-Rundgang", "/rundgang/beispiel"], ["Anmelden", "/login"]]],
  ["Für Studios", [["Partner werden", "/partners"], ["Studio anmelden", "/partners/onboarding"], ["Anleitung", "/partners/anleitung"]]],
  ["Rechtliches", [["AGB", "/agb"], ["Datenschutz", "/privacy"], ["Impressum", "/impressum"]]],
];

export function SiteFooter() {
  return <footer className="hm-foot"><Brand />
    {LINKS.map(([title, links]) => <nav key={title} aria-label={title}><b>{title}</b>{links.map(([label, href]) => <OriginLink key={href} href={href}>{label}</OriginLink>)}</nav>)}
    <p>© {new Date().getFullYear()} Gymora, ein Angebot der Trifti GmbH, Schweiz. Alle Bilder sind am Computer erzeugt, das Studio darin ist erfunden.{isDemoMode && " Entwicklungsvorschau."}</p></footer>;
}
