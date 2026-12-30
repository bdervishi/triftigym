import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./home.css";

export const metadata: Metadata = { title: "Seite nicht gefunden", robots: { index: false } };

/** The green thread of the films, torn. */
export default function NotFound() {
  return <div className="marketing-site hm-site"><SiteHeader /><main>
    <section className="hm-lost">
      <svg viewBox="0 0 1200 220" fill="none" aria-hidden="true"><path d="M-20 120C120 40 210 190 330 122S470 60 520 108c14 14 10 30-6 34" /><path d="M1010 118c-60 34-110 40-170 4s-96-44-132-14c-12 10-14 22-8 32" /><circle cx="1050" cy="112" r="46" /><path className="hm-band" d="M1050 66c-14 26-14 66 0 92M1081 78c-20 18-24 50-14 74" /></svg>
      <h1>Hier reisst der Faden</h1>
      <p>Diese Seite gibt es nicht oder nicht mehr. Vielleicht fehlt im Link ein Buchstabe.</p>
      <div className="hm-actions"><Link className="hm-button" href="/">Zur Startseite <ArrowRight size={18} aria-hidden="true" /></Link><Link className="hm-link" href="/login">Anmelden</Link><Link className="hm-link" href="/partners">Für Studios</Link></div>
    </section>
  </main><SiteFooter /></div>;
}
