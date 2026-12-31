"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, RotateCcw } from "lucide-react";
import { useGlide } from "@/lib/motion";
import { DEMO_SCENES, EMPTY_PROGRESS, GUIDE_HELP, GUIDE_STEPS, TABLET_LOCK, nextStep, readProgress, type GuideProgress, type Tablet } from "@/lib/studio-guide";

const KEY = "gymora.studio-guide";

/** Interactive guide for partner studios: steps to tick off, a visit to click through, answers for reception. */
export function StudioGuide({ demoQr, email }: { demoQr: string; email: string }) {
  return <><Steps /><Demo qr={demoQr} /><Help email={email} /></>;
}

function Steps() {
  const [progress, setProgress] = useState<GuideProgress>(EMPTY_PROGRESS);
  const [open, setOpen] = useState<string | null>(GUIDE_STEPS[0].id);
  useEffect(() => {
    let raw: string | null = null;
    try { raw = window.localStorage.getItem(KEY); } catch { /* storage blocked: the guide works, it just forgets */ }
    const saved = readProgress(raw);
    setProgress(saved); setOpen(nextStep(saved.done));
  }, []);
  const save = (next: GuideProgress) => { setProgress(next); try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* see above */ } };
  const toggle = (id: string) => {
    const done = progress.done.includes(id) ? progress.done.filter(item => item !== id) : [...progress.done, id];
    save({ ...progress, done });
    setOpen(done.includes(id) ? nextStep(done) : id);
  };
  const count = progress.done.length, total = GUIDE_STEPS.length;
  return <section className="sg-section" aria-labelledby="sg-steps">
    <div className="sg-head"><h2 id="sg-steps">Einrichten</h2>
      <div className="sg-progress"><span role="status">{count === total ? "Alles eingerichtet" : `${count} von ${total} erledigt`}</span><i aria-hidden="true">{GUIDE_STEPS.map(step => <b key={step.id} className={progress.done.includes(step.id) ? "is-done" : ""} />)}</i></div></div>
    <ol className="sg-steps">{GUIDE_STEPS.map((step, index) => {
      const done = progress.done.includes(step.id), expanded = open === step.id;
      return <li key={step.id} className={`${done ? "is-done" : ""} ${expanded ? "is-open" : ""}`}>
        <h3><button type="button" aria-expanded={expanded} aria-controls={`sg-${step.id}`} onClick={() => setOpen(expanded ? null : step.id)}>
          <span className="sg-number" aria-hidden="true">{done ? <Check size={18} /> : index + 1}</span><span>{step.title}{done && <span className="sg-hidden"> (erledigt)</span>}</span><ChevronDown size={20} aria-hidden="true" />
        </button></h3>
        <div id={`sg-${step.id}`} className="sg-body" hidden={!expanded}>
          {step.text.map(text => <p key={text}>{text}</p>)}
          {step.tablet && <TabletLock value={progress.tablet} onChange={tablet => save({ ...progress, tablet })} />}
          <div className="sg-actions">
            <button type="button" className={`button ${done ? "button-outline" : "button-lime"}`} onClick={() => toggle(step.id)}>{done ? "Wieder öffnen" : <><Check size={17} /> Erledigt</>}</button>
            {step.link && <Link className="sg-link" href={step.link.href}>{step.link.label} <ArrowRight size={16} /></Link>}
          </div>
        </div>
      </li>;
    })}</ol>
    {count === total && <p className="sg-finish"><b>Geschafft.</b> Scannen Sie den Code am Empfang zur Probe mit Ihrem eigenen Handy. Öffnet sich Gymora, funktioniert die Anzeige.</p>}
    <p className="sg-note">Ihr Fortschritt bleibt nur auf diesem Gerät gespeichert.{count > 0 && <> <button type="button" onClick={() => { save({ ...progress, done: [] }); setOpen(GUIDE_STEPS[0].id); }}>Zurücksetzen</button></>}</p>
  </section>;
}

function TabletLock({ value, onChange }: { value: Tablet; onChange: (tablet: Tablet) => void }) {
  const lock = TABLET_LOCK[value];
  const box = useGlide<HTMLDivElement>(value);
  return <div className="sg-tablet">
    <div ref={box} role="group" aria-label="Welches Tablet?" className="sg-choice">{(Object.keys(TABLET_LOCK) as Tablet[]).map(key => <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{TABLET_LOCK[key].label}</button>)}</div>
    <ol>{lock.steps.map(text => <li key={text}>{text}</li>)}</ol>
    <p className="sg-small">{lock.note}{lock.link && <> <a href={lock.link.href} target="_blank" rel="noreferrer">{lock.link.label}</a></>}</p>
  </div>;
}

function Demo({ qr }: { qr: string }) {
  const [scene, setScene] = useState(0);
  const main = useRef<HTMLButtonElement>(null);
  const go = (next: number) => { setScene(next); window.requestAnimationFrame(() => main.current?.focus({ preventScroll: true })); };
  const current = DEMO_SCENES[scene], last = scene === DEMO_SCENES.length - 1;
  const phone = [
    <p key="0" className="sg-phone-idle">Kamera bereit</p>,
    <PhoneCard key="1" title="Training starten" text="Code vom QR-Scan übernommen." button="Einchecken" />,
    <PhoneCard key="2" title="Training läuft" text="Check-in erfasst. Scanne beim Gehen den QR-Code erneut." />,
    <p key="3" className="sg-phone-idle">Kamera bereit</p>,
    <PhoneCard key="4" title="Training beenden" text="Code vom QR-Scan übernommen." button="Auschecken" />,
    <PhoneCard key="5" title="Ausgecheckt" text="Bis zum nächsten Mal." done />,
  ][scene];
  return <section className="sg-section sg-demo" aria-labelledby="sg-demo">
    <h2 id="sg-demo">Probelauf: ein Besuch</h2>
    <p className="sg-lead">Klicken Sie einen Besuch durch, wie ihn Ihre Mitglieder erleben. Es ist ein Beispiel, es entsteht kein Check-in.</p>
    <div className="sg-stage">
      <div className="sg-devices" aria-hidden="true">
        <div className={`sg-reception ${scene === 0 || scene === 3 ? "is-active" : ""}`}><small>Tablet am Empfang</small><div dangerouslySetInnerHTML={{ __html: qr }} /><b>{scene < 3 ? "K7P4-QX9M" : "R2TN-6HVC"}</b></div>
        <div className={`sg-phone ${scene === 0 || scene === 3 ? "" : "is-active"}`}><small>Handy des Mitglieds</small>{phone}</div>
      </div>
      <div className="sg-story">
        <div role="status"><small>Moment {scene + 1} von {DEMO_SCENES.length}</small><h3>{current.title}</h3><p>{current.text}</p></div>
        {scene >= 2 && <div className="sg-row"><small>Portal, «Check-ins»</small><p><span>Mitglied</span><span>{last ? "1 Std. 10 Min." : "läuft"}</span><b className={last ? "is-done" : ""}>{last ? "Ausgecheckt" : "Eingecheckt"}</b></p></div>}
        <div className="sg-actions">
          <button ref={main} type="button" className="button button-lime" onClick={() => go(last ? 0 : scene + 1)}>{current.action ?? <><RotateCcw size={16} /> Noch einmal</>}</button>
          {scene > 0 && !last && <button type="button" className="sg-link" onClick={() => go(scene - 1)}>Zurück</button>}
        </div>
      </div>
    </div>
  </section>;
}

function PhoneCard({ title, text, button, done }: { title: string; text: string; button?: string; done?: boolean }) {
  return <div className="sg-phone-card">{done && <span><Check size={20} /></span>}<strong>{title}</strong><p>{text}</p>{button && <i>{button}</i>}</div>;
}

function Help({ email }: { email: string }) {
  const [chosen, setChosen] = useState(GUIDE_HELP[0].id);
  const answers = useRef<HTMLDivElement>(null);
  // On a phone the answer stands below the list: bring it into view.
  const choose = (id: string) => { setChosen(id); window.requestAnimationFrame(() => answers.current?.scrollIntoView({ block: "nearest" })); };
  return <section className="sg-section" aria-labelledby="sg-help">
    <h2 id="sg-help">Was ist los am Empfang?</h2>
    <div className="sg-help">
      <div role="group" aria-labelledby="sg-help">{GUIDE_HELP.map(item => <button type="button" key={item.id} aria-pressed={item.id === chosen} onClick={() => choose(item.id)}>{item.question}</button>)}</div>
      <div ref={answers} role="status" className="sg-answers">{GUIDE_HELP.map(item => <div key={item.id} hidden={item.id !== chosen}><h3>{item.question}</h3>{item.answer.map(text => <p key={text}>{text}</p>)}</div>)}</div>
    </div>
    <p className="sg-contact">Nicht dabei? Schreiben Sie an <a href={`mailto:${email}`}>{email}</a>.</p>
  </section>;
}
