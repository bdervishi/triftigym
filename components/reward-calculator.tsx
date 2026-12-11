"use client";
import { useState } from "react";
export function RewardCalculator() {
  const [days, setDays] = useState(12);
  return <div className="reward-calculator"><div className="calculator-top"><span>DEIN TRAINING. DEIN VORTEIL.</span><span>Rechenbeispiel</span></div><label htmlFor="training-days">Trainingstage im Monat <strong>{days}</strong></label><input id="training-days" type="range" min="0" max="30" value={days} onChange={event => setDays(Number(event.target.value))} /><div className="range-labels"><span>0 Tage</span><span>30 Tage</span></div><div className="calculator-lines"><p><span>Mitgliedschaft</span><b>CHF 150</b></p><p><span>{days} × CHF 5 Reward</span><b>− CHF {days * 5}</b></p></div><div className="calculator-total"><span>Effektive Monatskosten</span><output aria-live="polite">CHF {150 - days * 5}</output></div><p className="fine-print">Beispieltarif. Ein Reward pro gültigem Trainingstag, nach bestätigter Trainingsdauer. Maximal CHF 150 pro Monat.</p></div>;
}
