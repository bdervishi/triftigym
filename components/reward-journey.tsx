"use client";
import { useState } from "react";
import { Trophy, Activity, Sparkles } from "lucide-react";

export function RewardJourney({ visits, demo = false }: { visits: number; demo?: boolean }) {
  const [replay, setReplay] = useState(0);
  const points = visits * 100;
  const level = Math.floor(visits / 5) + 1;
  return <section className="reward-journey" aria-label="Trainingsfortschritt">
    <div><p className="eyebrow">DEINE TRAININGSREISE {demo ? "· VORFÜHRUNG" : ""}</p><h2>Dranbleiben zahlt sich aus.</h2>
      <p>Jedes abgeschlossene Training ist ein Schritt weiter. Erholung gehört dazu.</p></div>
    <div className="journey-body" key={replay}>
      <div className="journey-ring" style={{ "--progress": `${(visits % 5) * 20}%` } as React.CSSProperties}><div><Activity size={32} /><strong>Level {level}</strong><span>{visits} Trainings</span></div></div>
      <div><strong className="journey-points">{points.toLocaleString("de-CH")} <small>Punkte</small></strong><p>{5 - visits % 5} Trainings bis zum nächsten Level</p>
        <div className="journey-badges">{[5, 10, 20].map(goal => <span key={goal} className={visits >= goal ? "unlocked" : ""}><Trophy size={18} /> {goal} Trainings {visits >= goal ? "✓" : ""}</span>)}</div>
      </div>
    </div>
    <p className="fine-print">Aktivitätsanzeige, keine Gesundheitsmessung. Punkte sind kein Geldguthaben.{demo ? " Alle Werte sind Beispieldaten." : ""}</p>
    {demo && <button className="button button-lime" onClick={() => setReplay(value => value + 1)}><Sparkles size={18} /> Animation vorführen</button>}
  </section>;
}
