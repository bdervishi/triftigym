import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Film } from "@/components/marketing/film";
import { LiveDemo } from "@/components/marketing/live-demo";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { OPERATOR } from "@/lib/legal";
import "../home.css";
import "./live.css";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Live Floor", description: "Live Floor zeigt im Studio, welche Geräte frei, belegt oder bald frei sind. Die Bilder bleiben im Studio, Gesichter werden nicht erkannt. Im Pilotbetrieb.", path: "/coach", preview: "live-floor", previewAlt: "Welches Gerät ist frei? Laufbänder mit den Hinweisen Frei, Belegt und Bald frei.", shareTitle: "Live Floor: Welches Gerät ist frei?" });
const Arrow = () => <ArrowRight size={18} aria-hidden="true" />;

const QUESTIONS = [
  ["Erkennt die Kamera, wer trainiert?", "Nein. Sie erkennt nur, ob eine Person im Bereich eines Geräts steht. Es gibt keine Gesichtserkennung und keine Verbindung zum Mitgliedskonto."],
  ["Was passiert, wenn jemand nur vorbeigeht?", "Jedes Gerät hat einen eigenen Bereich, den du im Kamerabild einzeichnest. Wie gut das bei viel Betrieb funktioniert, hängt vom Blickwinkel ab. Genau das prüfen wir im Pilot bei dir vor Ort."],
  ["Welche Kameras brauche ich?", "Netzwerkkameras und einen kleinen Rechner im Studio. Welche Modelle passen und wo sie hängen, legen wir bei einer Begehung fest."],
  ["Was kostet Live Floor?", "Das hängt von Fläche und Anzahl Kameras ab. Du bekommst ein Angebot, bevor etwas montiert wird."],
];

export default function LiveFloorPage() {
  const mail = OPERATOR.email ?? "info@gymora.ch";
  return <div className="marketing-site hm-site lv-site"><SiteHeader /><main>
    <LiveDemo><h1>Welches Gerät ist frei?</h1><p>Live Floor zeigt es auf dem Bildschirm am Eingang. Probier es aus: Tippe auf ein Gerät und schick jemanden trainieren.</p></LiveDemo>

    <section className="lv-private"><div><h2>Das Bild bleibt im Studio</h2><p>Ein Rechner im Studio wertet das Kamerabild aus. Es wird nicht gespeichert und nicht verschickt. Für Live Floor bekommt Gymora nur Gerät, Status und Uhrzeit, wie in dieser Tabelle.</p><p>Ein Schild im Studio weist auf die Kameras hin.</p><Link className="hm-more" href="/privacy">Zum Datenschutzhinweis <Arrow /></Link></div>
      <table><caption>Das kommt bei Gymora an (Beispiel)</caption><thead><tr><th scope="col">Zeit</th><th scope="col">Gerät</th><th scope="col">Status</th></tr></thead><tbody>{[["18:21", "Laufband 4", "belegt"], ["18:24", "Bike 1", "wird frei"], ["18:25", "Bike 1", "frei"], ["18:31", "Laufband 2", "belegt"]].map(row => <tr key={row[0]}>{row.map(cell => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table></section>

    <Film name="livefloor" title="Der kürzeste Weg zum freien Gerät"><p>Der grüne Faden zeigt, wie aus einem Kamerabild ein klares «frei» wird.</p></Film>

    <section className="lv-use"><h2>Drei Orte, an denen es hilft</h2><dl>
      <div><dt>Am Eingang</dt><dd>Ein Bildschirm zeigt alle Geräte als Ampel. Wer hereinkommt, sieht sofort, wo Platz ist.</dd></div>
      <div><dt>Auf dem Handy</dt><dd>Mitglieder sehen denselben Stand in ihrem Gymora-Konto.</dd></div>
      <div><dt>In deinem Portal</dt><dd>Du siehst, welche Geräte wann ausgelastet sind, und planst danach deine Fläche.</dd></div>
    </dl></section>

    <section className="lv-pilot"><div><h2>Wo wir stehen</h2><p>In einem ersten Test mit einem Handy als Kamera und einer Person hat die Erkennung funktioniert. In einem Studio mit vollem Betrieb ist sie noch nicht erprobt.</p><p>Darum suchen wir <b>Pilot-Studios</b>, die Live Floor mit uns testen.</p></div>
      <div className="lv-ask"><Link className="hm-button hm-dark" href="/partners/onboarding">Studio anmelden <Arrow /></Link><a className="hm-link" href={`mailto:${mail}?subject=${encodeURIComponent("Live Floor im Pilot")}`}>Zuerst eine Frage stellen</a></div></section>

    <section className="hm-faq"><h2>Häufige Fragen</h2><div>{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>
  </main><SiteFooter /></div>;
}
