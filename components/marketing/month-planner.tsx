"use client";
import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { EXAMPLE_PLAN } from "@/lib/domain/training-cost";
import { MONTH_DAYS, nextBill, RHYTHMS, rhythmDays } from "@/lib/domain/training-month";

const MOVES: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** A month to tap: every training day takes something off the next bill. */
export function MonthPlanner() {
  const [days, setDays] = useState(() => new Set(rhythmDays(3)));
  const [current, setCurrent] = useState(1);
  const grid = useRef<HTMLDivElement>(null);
  const { credit, bill } = nextBill(days.size);

  function toggle(day: number) { setCurrent(day); setDays(previous => { const next = new Set(previous); if (!next.delete(day)) next.add(day); return next; }); }
  function move(event: KeyboardEvent) {
    const step = MOVES[event.key], target = current + step;
    if (!step) return;
    event.preventDefault();
    if (target < 1 || target > MONTH_DAYS) return;
    setCurrent(target);
    grid.current?.querySelector<HTMLElement>(`[data-day="${target}"]`)?.focus();
  }

  return <section className="hm-month" aria-label="Rechenbeispiel für einen Monat">
    <p className="hm-month-title" id="hm-month-title">Tippe die Tage an, an denen du trainierst</p>
    <div className="hm-rhythm" role="group" aria-label="Schnellauswahl">{Object.keys(RHYTHMS).map(Number).map(count => {
      const chosen = rhythmDays(count), on = chosen.length === days.size && chosen.every(day => days.has(day));
      return <button key={count} type="button" aria-pressed={on} onClick={() => setDays(new Set(chosen))}>{count}× pro Woche</button>;
    })}</div>
    <div className="hm-weekdays" aria-hidden="true">{WEEKDAYS.map(day => <span key={day}>{day}</span>)}</div>
    <div className="hm-days" ref={grid} role="group" aria-labelledby="hm-month-title" onKeyDown={move}>{Array.from({ length: MONTH_DAYS }, (_, index) => index + 1).map(day =>
      <button key={day} type="button" data-day={day} tabIndex={day === current ? 0 : -1} aria-pressed={days.has(day)} aria-label={`${WEEKDAYS[(day - 1) % 7]}, Tag ${day}`} style={{ "--i": day } as CSSProperties} onClick={() => toggle(day)}>{day}</button>)}
    </div>
    <dl className="hm-bill">
      <div><dt>Monatsabo</dt><dd>CHF {EXAMPLE_PLAN.price}</dd></div>
      <div><dt>{days.size} {days.size === 1 ? "Training" : "Trainings"} zu CHF {EXAMPLE_PLAN.reward}</dt><dd>{credit ? `− CHF ${credit}` : "CHF 0"}</dd></div>
      <div className="hm-total"><dt>Nächste Rechnung</dt><dd aria-live="polite"><span key={bill}>CHF {bill}</span></dd></div>
    </dl>
  </section>;
}
