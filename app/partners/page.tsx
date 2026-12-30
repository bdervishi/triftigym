import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FreeMachines } from "@/components/marketing/free-machines";
import { Film } from "@/components/marketing/film";
import { StudioWall } from "@/components/studio-wall";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { salesOpenPublic } from "@/lib/sales";
import "../home.css";
import "./onboarding/onboarding.css";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Partner werden", description: "Mach dein Studio zum Teil des Gymora-Netzes: Check-in mit dem Handy, Besuche und Abrechnung im Studio-Portal. Jetzt unverbindlich anfragen.", path: "/partners", preview: "partner", previewAlt: "Dein Studio im Gymora-Netz. Empfang eines erfundenen Beispielstudios.", shareTitle: "Dein Studio im Gymora-Netz" });
export const revalidate = 300;
const Arrow = () => <ArrowRight size={18} aria-hidden="true" />;

export default async function PartnersPage() {
  const open = await salesOpenPublic();
  const questions = [
    ["Was kostet mich das?", "Die Konditionen legen wir gemeinsam fest, bevor etwas startet. Die Anfrage ist unverbindlich, und durch die Anmeldung entsteht kein Vertrag."],
    ["Was brauche ich dafür?", "Ein Tablet mit Internet und einen Platz mit Stromanschluss am Empfang. Für Live Floor kommen passende Kameras dazu."],
    ["Bekomme ich dadurch mehr Mitglieder?", "Das ist unser Ziel, versprechen können wir es nicht. Auf der Warteliste nennen Interessierte ihr Wunschstudio, so fragen wir zuerst dort an, wo es Nachfrage gibt."],
    ["Wann geht es los?", open ? "Sobald dein Studio freigegeben und eingerichtet ist, erscheint es im Verzeichnis." : "Wir bauen das Netz in Zürich gerade auf, noch ist kein Studio dabei. Die Abos werden buchbar, sobald das erste Studio bereit ist."],
  ];
  return <div className="marketing-site hm-site"><SiteHeader action={{ label: "Mitmachen", href: "/partners/onboarding" }} /><main>
    <section className="hm-pitch"><Image src="/szenen/flaeche.webp" alt="" fill sizes="100vw" priority /><div>
      <h1>Ein Abo, viele Studios. Deines auch?</h1>
      <p>Gymora ist ein Fitness-Abo für mehrere Studios. Mitglieder checken bei dir mit dem Handy ein, du siehst jeden Besuch in deinem Studio-Portal.{!open && <> Wir starten in Zürich und suchen <b>die ersten Studios</b>.</>}</p>
      <div className="hm-actions"><Link className="hm-button" href="/partners/onboarding">Studio anmelden <Arrow /></Link><Link className="hm-link" href="/partners/anleitung">So läuft die Einrichtung</Link></div>
    </div></section>

    <Film name="studio" title="So kommen Mitglieder zu dir"><p>Der grüne Faden führt aus den Quartieren in dein Studio. Jeder Check-in landet in deinem Portal.</p></Film>

    <section className="hm-get" id="usp-studios"><h2>Das bekommst du</h2>
      <article className="hm-row"><StudioWall name="Dein Studio" /><div><h3>Check-in ohne neue Kasse</h3><p>Ein Tablet am Empfang zeigt einen QR-Code, der sich laufend ändert. Mitglieder scannen ihn beim Kommen und beim Gehen. Mehr braucht es nicht.</p></div></article>
      <article className="hm-row hm-flip"><Image src="/szenen/bikestudio.webp" alt="Bike-Studio des Beispielstudios mit blauem Licht" width={1600} height={1200} sizes="(max-width: 960px) 100vw, 640px" /><div><h3>Deine Räume in 360 Grad</h3><p>Aus deinen Fotos wird ein Rundgang, den Interessierte im Browser öffnen. Du stellst ihn im Studio-Portal selbst zusammen.</p><Link className="hm-more" href="/rundgang/beispiel">Beispiel ansehen <Arrow /></Link></div></article>
      <article className="hm-row"><FreeMachines /><div><h3>Freie Geräte auf einen Blick</h3><p>Live Floor zeigt pro Gerät, ob es frei, belegt oder bald frei ist. Gesichter werden nicht erkannt. Das Modul ist im Pilotbetrieb, wir richten es mit dir ein.</p><Link className="hm-more" href="/coach">Mehr zu Live Floor <Arrow /></Link></div></article>
      <ul className="hm-portal"><li><b>Besuche</b>Jeder Check-in mit Datum und Dauer.</li><li><b>Auszahlungen</b>Jeder Monat mit Abrechnung an einem Ort.</li><li><b>Profil</b>Adresse, Angebot und Bilder pflegst du selbst.</li></ul>
    </section>

    <section className="hm-visit hm-start" id="application"><h2>So kommst du dazu</h2><ol>
      <li><time>1</time><h3>Du meldest dein Studio an</h3><p>Konto erstellen, Standort eingeben, einreichen. Den Stand deiner Anfrage siehst du jederzeit.</p></li>
      <li><time>2</time><h3>Wir klären die Konditionen</h3><p>Wir schauen uns deinen Standort an und besprechen Aufnahme und Vergütung persönlich mit dir.</p></li>
      <li><time>3</time><h3>Du richtest dein Studio ein</h3><p>Nach der Freigabe öffnet sich dein Portal. Die Anleitung führt dich durch alle fünf Schritte.</p></li>
    </ol><Link className="hm-button" href="/partners/onboarding">Studio anmelden <Arrow /></Link></section>

    <section className="hm-faq"><h2>Häufige Fragen</h2><div>{questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>
  </main><SiteFooter /></div>;
}
