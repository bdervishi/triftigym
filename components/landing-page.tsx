import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MonthPlanner } from "@/components/marketing/month-planner";
import { FreeMachines } from "@/components/marketing/free-machines";
import { OriginLink } from "@/components/origin-link";
import { Film } from "@/components/marketing/film";
import { ScrollFilm } from "@/components/marketing/scroll-film";
import { StudioWall } from "@/components/studio-wall";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ZURICH } from "@/lib/domain/zurich";
import films from "@/tools/filme/texte.json";
import "@/app/home.css";
import "@/app/partners/onboarding/onboarding.css";

const SCROLL_LINES = films.mitglied.saetze.map(([from, , text]) => ({ from: Number(from), text: String(text) }));

const Arrow = () => <ArrowRight size={18} aria-hidden="true" />;

/** Until the sale of subscriptions is open, every member link leads to the waiting list. */
export function LandingPage({ salesOpen }: { salesOpen: boolean }) {
  const start = salesOpen ? { label: "Jetzt starten", href: "/registrieren" } : { label: "Auf die Warteliste", href: "/warteliste" };
  const questions: [string, string][] = [
    ["Wie kommt das Guthaben auf meine Rechnung?", "Im Beispieltarif bekommst du CHF 5 pro gültigem Trainingstag, höchstens bis zum Preis deines Abos. Dein Guthaben wird automatisch von der nächsten Monatsrechnung abgezogen, der Rest bleibt für den Folgemonat stehen. Endet dein Abo, kannst du es noch 12 Monate lang mit einem neuen Abo nutzen. Eine Barauszahlung gibt es nicht."],
    ["Welche Studios kann ich besuchen?", salesOpen ? "Mit einem aktiven Abo kannst du alle freigeschalteten Partner-Studios besuchen. Die Standorte findest du nach der Anmeldung im Studio-Verzeichnis." : "Noch keine. Wir bauen das Netz in Zürich gerade auf und sprechen zuerst mit den Studios, die auf der Warteliste am häufigsten gewünscht werden. Abos kannst du buchen, sobald das erste Studio dabei ist."],
    ["Was ist ein gültiges Training?", "Du brauchst ein aktives Abo, scannst beim Kommen und beim Gehen den QR-Code am Empfang (oder tippst den Code darunter ein) und trainierst mindestens die im Tarif festgelegte Dauer. Pro Tag zählt höchstens ein Training. Vergisst du das Auschecken, endet das Training nach 5 Stunden ohne Guthaben."],
    ["Ich führe ein Studio. Wie mache ich mit?", "Du meldest dein Studio online an, die Anfrage ist unverbindlich. Danach schauen wir uns deinen Standort an und klären die Konditionen persönlich mit dir."],
  ];
  return <div className="marketing-site hm-site"><SiteHeader action={salesOpen ? { label: "Abo starten", href: "/registrieren" } : { label: "Warteliste", href: "/warteliste" }} /><main>
    <section className="hm-hero"><div className="hm-intro">
      <h1>Jedes Training senkt deine Rechnung</h1>
      <p>{salesOpen ? "Gymora ist ein Fitness-Abo für mehrere Studios. Für jeden gültigen Trainingstag bekommst du Guthaben auf deine nächste Monatsrechnung." : <>Gymora wird ein Fitness-Abo für mehrere Studios in Zürich. Für jeden gültigen Trainingstag bekommst du Guthaben auf deine nächste Monatsrechnung. <b>Noch ist kein Studio dabei.</b></>}</p>
      <div className="hm-actions"><OriginLink className="hm-button" href={start.href}>{start.label} <Arrow /></OriginLink><a className="hm-link" href="#how-it-works">So funktioniert’s</a></div>
      <p className="hm-note">Gerechnet mit dem Beispieltarif: CHF 150 pro Monat, CHF 5 Guthaben pro gültigem Trainingstag.</p>
    </div><MonthPlanner /></section>

    <section className="hm-visit" id="how-it-works">
      <h2>So läuft ein Training</h2>
      <ol>
        <li><time>18:04</time><h3>Einchecken</h3><p>Du scannst mit dem Handy den QR-Code am Empfang.</p></li>
        <li><span className="hm-bar">68 Minuten</span><h3>Trainieren</h3><p>Der Besuch zählt ab der Mindestdauer deines Tarifs.</p></li>
        <li><time>19:12</time><h3>Auschecken</h3><p>Du scannst den Code beim Gehen noch einmal.</p></li>
        <li><strong>CHF 5</strong><h3>Weniger zahlen</h3><p>Das Guthaben geht von deiner nächsten Rechnung ab.</p></li>
      </ol>
    </section>

    <ScrollFilm name="mitglied" title="Vom Training zur kleineren Rechnung" lines={SCROLL_LINES} note={String(films.mitglied.klein[2])} next="#gyms" action={<OriginLink className="hm-button" href={start.href}>{start.label} <Arrow /></OriginLink>}>
      <Film name="mitglied" title="Vom Training zur kleineren Rechnung"><p>Folge dem grünen Faden: von deiner Monatsrechnung ins Studio und wieder zurück.</p></Film>
    </ScrollFilm>

    <section className="hm-studios" id="gyms">
      <div className="hm-tour"><Image src="/szenen/bikestudio.webp" alt="Bike-Studio des Beispielstudios mit blauem Licht und Leuchtschrift" width={1600} height={1200} sizes="(max-width: 960px) 100vw, 760px" />
        <div><h2>Schau dich um, bevor du hingehst</h2><p>Studios können ihre Räume als 360°-Rundgang zeigen. Probier es im erfundenen Beispielstudio aus.</p><OriginLink className="hm-button" href="/rundgang/beispiel">Rundgang starten <Arrow /></OriginLink></div></div>
      <div className="hm-wish"><h2>{salesOpen ? "Finde dein Studio" : "Welches Studio soll zuerst dabei sein?"}</h2><p>{salesOpen ? "Im Verzeichnis siehst du alle Partner-Studios mit Adresse und Angebot." : "Tippe auf der Karte von Zürich auf dein Quartier und nenne dein Wunschstudio. Wir fragen zuerst dort an, wo sich die meisten eines wünschen."}</p>
        <div className="hm-minimap" aria-hidden="true">{ZURICH.map(({ code, row, column }) => <i key={code} style={{ gridRow: row, gridColumn: column }} />)}</div>
        <OriginLink className="hm-button hm-dark" href={salesOpen ? "/member/gyms" : "/warteliste"}>{salesOpen ? "Studios ansehen" : "Wunschstudio nennen"} <Arrow /></OriginLink></div>
    </section>

    <section className="hm-city"><Image src="/szenen/fadenjagd.webp" alt="Eine Strasse in Zürich in der Abendsonne: Eine Person im grünen Kapuzenpullover springt mit dem Velo über eine Absperrung und jagt grünen Lichtern nach" width={1600} height={900} sizes="(max-width: 1290px) 100vw, 1184px" />
      <div><h2>Fadenjagd durch Zürich</h2><p>Sammle mit dem Velo die grünen Lichter, bevor dir der Faden ausgeht. Die Strasse im Kreis 4 gibt es wirklich, und jeden Tag liegt alles anders. Kostenlos und ohne Anmeldung.</p><OriginLink className="hm-button" href="/stadt">Fadenjagd spielen <Arrow /></OriginLink></div>
      <small>Häuser echt, Fassaden erfunden. Geodaten © swisstopo</small></section>

    <section className="hm-game"><svg viewBox="0 0 100 40" aria-hidden="true"><path d="M5 35V15H15V5H35V25H25V35H55V5H75V25H65V35H85" /><circle cx="35" cy="5" r="4.4" /><circle cx="55" cy="35" r="4.4" /><circle cx="75" cy="5" r="4.4" /><circle className="is-ball" cx="85" cy="35" r="5" /><circle cx="86.6" cy="35" r="2.4" /><circle className="is-pupil" cx="87.3" cy="35" r="1.1" /></svg>
      <div><h2>Jeden Tag ein neues Rätsel</h2><p>Zieh den grünen Faden durchs Studio und senke deine Spielrechnung. Dauert etwa eine Minute, ohne Anmeldung.</p><OriginLink className="hm-button" href="/spiel">Heutiges Rätsel spielen <Arrow /></OriginLink></div></section>

    <section className="hm-live" id="usp"><FreeMachines />
      <div><h2>Sehen, was gerade frei ist</h2><p>Mit Live Floor zeigt ein Studio an, welche Geräte frei, belegt oder bald frei sind. Eine Kamera erkennt, ob jemand im Bereich eines Geräts steht. Gesichter erkennt sie nicht.</p><p className="hm-note">Live Floor ist im Pilotbetrieb. Welche Studios es anbieten, steht noch nicht fest.</p></div>
    </section>

    <section className="hm-partner" id="partners"><div><h2>Du führst ein Studio?</h2><p>Mitglieder checken bei dir mit dem Handy ein, du siehst jeden Besuch in deinem Studio-Portal. Die Konditionen klären wir persönlich.</p>
      <div className="hm-actions"><Link className="hm-button" href="/partners">Mehr für Studios <Arrow /></Link><Link className="hm-link" href="/partners/onboarding">Studio anmelden</Link></div></div><StudioWall name="Dein Studio" /></section>

    <section className="hm-faq"><h2>Gut zu wissen</h2><div>{questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>
  </main><SiteFooter /></div>;
}
