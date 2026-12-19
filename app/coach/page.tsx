import Link from "next/link";
import { ArrowUpRight, Bot, Camera, Dumbbell, HeartPulse, ScanLine, Sparkles, TrendingUp, Users, Zap } from "lucide-react";
import { Brand } from "@/components/brand";
import "./coach.css";

const steps = [
  ["01", "Kamera erfasst die Fläche", "Eine vorhandene Decken- oder Weitwinkelkamera beobachtet definierte Gerätezonen."],
  ["02", "KI erkennt Status", "Anonyme Gerätebelegung wird als frei, belegt oder gerade am Freigeben klassifiziert."],
  ["03", "Bildschirm zeigt freie Geräte", "Mitglieder sehen am Eingang oder auf dem Handy, wo gerade trainiert werden kann."],
];

export default function CoachPage() {
  return <main className="coach-page">
    <nav className="coach-nav"><Brand href="/" /><span className="coach-module"><i /> GYMORA MODULE / 01</span><Link href="/partners" className="coach-nav-cta">Als Studio sprechen <ArrowUpRight size={17} /></Link></nav>
    <section className="coach-hero">
      <div className="coach-copy"><p className="coach-eyebrow"><Camera size={15}/> INTELLIGENTE GERÄTEBELEGUNG</p><h1>Freie Geräte.<br/><em>Auf einen Blick.</em></h1><p className="coach-lede">Gymora erkennt über vorhandene Studiokameras, welche Trainingsgeräte frei oder belegt sind, und zeigt den Live-Status gut sichtbar auf einem Bildschirm.</p><div className="coach-actions"><a href="#konzept" className="coach-primary">Live-Konzept ansehen <ArrowUpRight size={18}/></a><Link href="/partners" className="coach-secondary">Als Studio Pilot besprechen</Link></div><div className="coach-proof"><span><i/> Eigenes Gymora-Modul für Studios</span><span>Konzeptdemo · KI-Erkennung noch zu entwickeln</span></div></div>
      <div className="coach-stage" aria-label="3D-Konzept eines Fitnessstudios mit Kameraerkennung und Live-Bildschirm für Geräteverfügbarkeit">
        <div className="stage-grid"/><div className="stage-glow"/><div className="stage-ring ring-one"/><div className="stage-ring ring-two"/>
        <div className="stage-label label-top"><span>GYMORA LIVE FLOOR</span><b>CAMERA CONNECTED</b></div>
        <div className="bot-shadow"/><div className="bot">
          <div className="bot-antenna"><i/></div><div className="bot-head"><div className="bot-ear left"/><div className="bot-ear right"/><div className="bot-face"><i/><i/><span/></div><div className="bot-cheek left"/><div className="bot-cheek right"/></div>
          <div className="bot-neck"/><div className="bot-body"><div className="bot-core"><Zap size={24} fill="currentColor"/></div><span className="bot-chest-label">G</span><div className="bot-shoulder left"/><div className="bot-shoulder right"/></div>
          <div className="bot-arm left"><i/><b/></div><div className="bot-arm right"><i/><b/></div><div className="bot-hip"/><div className="bot-leg left"><i/><b/></div><div className="bot-leg right"><i/><b/></div>
        </div>
        <div className="float-chip chip-one"><span><Camera size={16}/></span><div><b>Decken-Kamera</b><small>Erkennt Gerätebereiche</small></div></div>
        <div className="float-chip chip-two"><span><HeartPulse size={16}/></span><div><b>6 Geräte frei</b><small>Live-Status aktualisiert</small></div></div>
        <div className="stage-label label-bottom"><span>MOVE WITH PURPOSE</span><span>01 / 03</span></div>
      </div>
    </section>
    <div className="coach-marquee"><div>MEHR MOTIVATION <i>✳</i> MEHR BINDUNG <i>✳</i> MEHR BEWEGUNG <i>✳</i> MEHR MOTIVATION <i>✳</i> MEHR BINDUNG <i>✳</i> MEHR BEWEGUNG <i>✳</i></div></div>
    <section className="coach-section" id="konzept"><div className="coach-section-head"><p className="coach-eyebrow">DAS MODUL</p><h2>Die Fläche sehen.<br/><em>Verfügbarkeit zeigen.</em></h2><p>Gymora Live Floor verbindet Kamerasicht, Geräteerkennung und ein Live-Board. Das Ziel: weniger Suchen, bessere Verteilung auf der Trainingsfläche und ein hilfreicher Überblick am Eingang.</p></div><div className="coach-steps">{steps.map(([n,title,copy])=><article key={n}><div className="step-head"><span>{n}</span><Bot size={20}/></div><h3>{title}</h3><p>{copy}</p></article>)}</div></section>
    <section className="coach-benefits"><div className="benefit-art"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="benefit-icon"><Dumbbell size={39}/></div><div className="benefit-tag tag-a"><Camera size={17}/> Camera AI</div><div className="benefit-tag tag-b"><ScanLine size={17}/> Live Board</div></div><div className="benefit-copy"><p className="coach-eyebrow">FÜR FITNESSSTUDIOS</p><h2>Die Kamera sieht.<br/><em>Der Screen hilft.</em></h2><p>Das System ordnet Personen anonymisierten Trainingszonen zu und erkennt, ob ein Gerät genutzt wird. Auf dem Bildschirm erscheinen Gerätename, Status und gegebenenfalls eine geschätzte Restzeit.</p><ul><li><span>01</span> Freie Geräte auf einen Blick</li><li><span>02</span> „Belegt“ oder „wird bald frei“ Status</li><li><span>03</span> Auslastung nach Bereich und Tageszeit</li></ul><small>Konzeptannahme: Erkennung und Belegungslogik müssen im Pilot getestet werden; Datenschutz und Kamerawinkel sind vor Ort abzuklären.</small></div></section>
    <section className="coach-demo"><div className="demo-text"><p className="coach-eyebrow">DAS MITGLIEDER-DISPLAY</p><h2>„Wo kann ich<br/><em>jetzt trainieren?“</em></h2><p>Ein Bildschirm am Eingang zeigt in Echtzeit, was frei ist. Auf Wunsch kann derselbe Status später auch in der Gymora-Mitgliederansicht erscheinen.</p><span className="demo-note"><Sparkles size={15}/> Beispielansicht · illustrative Live-Daten</span></div><div className="availability-screen"><header><b>gymora <i>LIVE FLOOR</i></b><span><i/> LIVE · 18:42</span></header><h3>GERÄTE JETZT</h3><div className="device-row"><i className="status-dot free"/><b>Laufband 01</b><span className="device-state busy">Belegt · 06:45</span></div><div className="device-row"><i className="status-dot free"/><b>Laufband 02</b><span className="device-state">Frei</span></div><div className="device-row"><i className="status-dot soon"/><b>Laufband 03</b><span className="device-state soon-text">Wird bald frei</span></div><div className="device-row"><i className="status-dot busy"/><b>Beinpresse</b><span className="device-state">Frei</span></div><div className="device-row"><i className="status-dot busy"/><b>Brustpresse</b><span className="device-state busy">Belegt · 12:10</span></div><div className="device-row"><i className="status-dot free"/><b>Bike 04</b><span className="device-state">Frei</span></div><footer><span><i className="status-dot free"/> Frei</span><span><i className="status-dot soon"/> Bald frei</span><span><i className="status-dot busy"/> Belegt</span></footer></div></section>
    <section className="coach-last"><div><p className="coach-eyebrow">GYMORA LIVE FLOOR · PILOTKONZEPT</p><h2>Mach freie Geräte<br/><em>sichtbar.</em></h2><p>Wir suchen Studios, die Kamera-Setup, Gerätebereiche und Statuslogik gemeinsam mit uns pilotieren.</p></div><Link href="/partners" className="coach-primary">Pilot besprechen <ArrowUpRight size={18}/></Link></section>
    <footer className="coach-footer"><Brand href="/"/><span>Gymora · betrieben von der Trifti GmbH</span><Link href="/privacy">Datenschutz</Link></footer>
  </main>;
}
