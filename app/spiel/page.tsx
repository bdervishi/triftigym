import type { Metadata } from "next";
import Link from "next/link";
import { FadenGame } from "@/components/game/faden-game";
import { SiteHeader } from "@/components/site-header";
import { pageMeta } from "@/lib/site-meta";
import "../warteliste/waitlist.css";
import "./spiel.css";

export const metadata: Metadata = pageMeta({ title: "Der grüne Faden: das Rätsel des Tages", description: "Jeden Tag ein neues Rätsel, etwa eine Minute lang. Zieh den Faden durchs Studio und senke deine Spielrechnung. Gratis und ohne Anmeldung.", path: "/spiel", preview: "spiel", previewAlt: "Der grüne Faden: Spielfeld mit nummerierten Geräten und einem grünen Faden", shareTitle: "Der grüne Faden: Wie schnell bist du heute?" });

/** Served as a finished file. Puzzle, clock and score run in the visitor's browser. */
export default function GamePage() {
  return <div className="marketing-site sp-site"><SiteHeader action={{ label: "Warteliste", href: "/warteliste" }} /><main><FadenGame /></main>
    <footer className="sp-foot"><Link href="/agb">AGB</Link><Link href="/privacy">Datenschutz</Link><Link href="/impressum">Impressum</Link></footer></div>;
}
