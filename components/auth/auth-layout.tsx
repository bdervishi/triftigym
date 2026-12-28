import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Brand } from "@/components/brand";
import { EXAMPLE_PLAN } from "@/lib/domain/training-cost";
import { formatMoney } from "@/lib/format";
import "./auth.css";

/** Two trainings a week over four weeks: the days that light up on the pass. */
const TRAINED = new Set([1, 4, 7, 10, 15, 18, 21, 25]);

/** The member's pass with an example month. While signing up it carries the name that is being typed. */
export function MemberPass({ name = "" }: { name?: string }) {
  return <figure className="au-pass">
    <div className="au-pass-card">
      <div className="au-pass-top"><span>Mitgliederpass</span><span>Beispielmonat</span></div>
      <strong className={name.trim() ? "au-pass-name is-set" : "au-pass-name"}>{name.trim() || "Dein Name"}</strong>
      <div className="au-pass-month" aria-hidden="true">{Array.from({ length: 28 }, (_, day) => <i key={day} className={TRAINED.has(day) ? "is-on" : ""} style={TRAINED.has(day) ? { animationDelay: `${300 + [...TRAINED].indexOf(day) * 90}ms` } : undefined} />)}</div>
      <div className="au-pass-sum"><span>{TRAINED.size} Trainingstage</span><b>{formatMoney(TRAINED.size * EXAMPLE_PLAN.reward, "CHF")} Guthaben</b></div>
    </div>
    <figcaption>Jeder gültige Trainingstag bringt {formatMoney(EXAMPLE_PLAN.reward, "CHF")} Guthaben, das wir von deiner nächsten Rechnung abziehen.</figcaption>
  </figure>;
}

/** For studios there is no pass to show, but the way to their portal. */
export function StudioSteps() {
  return <div className="au-steps"><h2>So kommt dein Studio zu Gymora</h2><ol>
    <li><b>Konto erstellen</b><span>Mit deiner geschäftlichen E-Mail-Adresse</span></li>
    <li><b>Standort einreichen</b><span>Name, Adresse und Angaben zum Studio</span></li>
    <li><b>Freigabe durch Gymora</b><span>Danach öffnet sich dein Studio-Portal</span></li>
  </ol></div>;
}

/** Frame of all account pages: the form on paper, the pass on ink. On phones the form comes straight below the logo. */
export function AuthLayout({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return <div className="au">
    <div className="au-main">
      <header className="au-head"><Brand /><Link href="/"><ArrowLeft size={16} aria-hidden="true" /> Zur Startseite</Link></header>
      <main className="au-body">{children}</main>
      <footer className="au-foot"><Link href="/agb">AGB</Link><Link href="/privacy">Datenschutz</Link><Link href="/impressum">Impressum</Link></footer>
    </div>
    <aside className="au-side" aria-label="Über Gymora">{aside}</aside>
  </div>;
}
