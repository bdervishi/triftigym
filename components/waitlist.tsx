"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Check, Copy, MailCheck, Share2 } from "lucide-react";
import { mailSuggestion } from "@/lib/domain/mail-hint";
import { errorText } from "@/lib/error-text";
import { EXAMPLE_PLAN, MAX_VISITS, trainingCost } from "@/lib/domain/training-cost";
import { formatMoney } from "@/lib/format";
import { calm, shakeInvalid } from "@/lib/motion";
import { ZURICH, ZURICH_COLUMNS, ZURICH_LAKE } from "@/lib/domain/zurich";
import { WAITLIST_CONSENT } from "@/lib/domain/waitlist-consent";
import { setJoined } from "@/lib/joined";

async function post(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Das hat nicht geklappt. Bitte versuche es noch einmal.");
}

/** Passes the page on; the link says that somebody recommended it. */
export function ShareLink({ path, text }: { path: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => `${window.location.origin}${path}`;
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: "Gymora", text, url: url() }); } catch { /* closed again */ } return; }
    try { await navigator.clipboard.writeText(url()); setCopied(true); window.setTimeout(() => setCopied(false), 3000); }
    catch { window.prompt("Link kopieren:", url()); }
  }
  return <button type="button" className="button button-outline" onClick={() => void share()}>{copied ? <><Copy size={16} /> Link kopiert</> : <><Share2 size={16} /> Link weitergeben</>}<span role="status" className="wl-hidden">{copied ? "Link kopiert" : ""}</span></button>;
}

/** Seconds until the confirmation can be asked for again; the database sends one every two minutes, three a day. */
const RESEND_AFTER = 125;
type Entry = { email: string; postalCode: string; wish: string; source: string; consent: boolean; website: string };

function ResendMail({ entry }: { entry: Entry }) {
  const [left, setLeft] = useState(RESEND_AFTER);
  const [times, setTimes] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + RESEND_AFTER * 1000;
    const timer = window.setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  async function resend() {
    setState("busy"); setError("");
    try { await post("/api/waitlist", entry); setTimes(count => count + 1); setState("sent"); setLeft(RESEND_AFTER); }
    catch (failure) { setError(errorText(failure, "Das hat nicht geklappt. Bitte versuche es noch einmal.")); setState("idle"); }
  }
  return <>
    {state === "sent" && <p role="status"><b>Ist dein Platz noch nicht bestätigt, kommt die E-Mail gleich noch einmal.</b></p>}
    {error && <p role="alert" className="wz-error">{error}</p>}
    {times < 2 ? <button type="button" className="wz-link" disabled={waiting || state === "busy"} onClick={() => void resend()}>{state === "busy" ? "Wird gesendet …" : waiting ? `E-Mail nochmals senden (in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")})` : "E-Mail nochmals senden"}</button>
      : <p className="wz-small">Mehr E-Mails schicken wir heute nicht an diese Adresse. Prüfe, ob sie richtig geschrieben ist.</p>}
  </>;
}

/** Counts that somebody opened the form, per day and link. */
export const countVisit = (source: string) => void fetch("/api/waitlist/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source }), keepalive: true }).catch(() => undefined);

/** The fields of the waiting list. An entry counts only after the link in the mail was opened. */
export function WaitlistFields({ source, code, onCode, onSent }: { source: string; code: string; onCode: (code: string) => void; onSent?: (sent: boolean) => void }) {
  const [step, setStep] = useState<"" | "is-busy" | "is-done">("");
  const [error, setError] = useState("");
  const [entry, setEntry] = useState<Entry | null>(null);
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const done = useRef<HTMLDivElement>(null);
  const quarter = ZURICH.find(item => item.code === code);
  useEffect(() => { if (sent) { done.current?.focus({ preventScroll: true }); done.current?.scrollIntoView({ block: "nearest" }); } }, [sent]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setStep("is-busy"); setError("");
    const form = new FormData(event.currentTarget);
    const next: Entry = { email, postalCode: code, wish: String(form.get("wish") ?? ""), source, consent: form.get("consent") === "on", website: String(form.get("website") ?? "") };
    try {
      await post("/api/waitlist", next);
      setStep("is-done");
      await new Promise(done => setTimeout(done, calm() ? 0 : 850)); // long enough to see the tick
      setEntry(next); setSent(true); setJoined(true); onSent?.(true);
    } catch (failure) { setError(errorText(failure, "Das hat nicht geklappt. Bitte versuche es noch einmal.")); }
    finally { setStep(""); }
  }
  if (sent && entry) return <div className="wz-done" ref={done} tabIndex={-1} role="status">
    <span aria-hidden="true"><MailCheck size={26} /></span>
    <h2>Schau in dein Postfach</h2>
    <p>Wir haben eine E-Mail an <b>{entry.email}</b> geschickt. Bestätige deinen Platz über den Link darin, erst dann zählt dein Eintrag.</p>
    <p className="wz-small">Nichts angekommen? Schau im Spam-Ordner nach. Stehst du schon auf der Liste, kommt keine neue E-Mail.</p>
    <div className="wz-again"><ResendMail entry={entry} /><button type="button" className="wz-link" onClick={() => { setSent(false); setJoined(false); onSent?.(false); }}>Adresse ändern</button></div>
  </div>;
  return <form className="wz-fields" onSubmit={submit} onInvalidCapture={shakeInvalid}>
    <label className="wz-code">Postleitzahl<input name="postalCode" required inputMode="numeric" pattern="[1-9][0-9]{3}" maxLength={4} title="Vier Ziffern, zum Beispiel 8004" autoComplete="postal-code" placeholder="8004" value={code} onChange={event => onCode(event.target.value.replace(/\D/g, ""))} /></label>
    <label><span>Wunschstudio{quarter && <em> in {quarter.name}</em>} <small>(freiwillig)</small></span><input name="wish" defaultValue={entry?.wish} maxLength={120} placeholder="Name des Studios" /></label>
    <label className="wz-wide">E-Mail-Adresse<input name="email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setHint(null); }} onBlur={() => setHint(mailSuggestion(email))} /></label>
    <p className="wz-hint wz-wide" role="status">{hint && <>Meintest du <button type="button" onClick={() => { setEmail(hint); setHint(null); }}>{hint.slice(hint.lastIndexOf("@"))}</button>?</>}</p>
    <label className="wl-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
    <label className="wz-consent wz-wide"><input type="checkbox" name="consent" required defaultChecked={entry?.consent} /><span>{WAITLIST_CONSENT} Mehr dazu im <Link href="/privacy">Datenschutzhinweis</Link>.</span></label>
    {error && <p role="alert" className="wz-error wz-wide">{error}</p>}
    <button className={`wz-submit wz-wide ${step}`} disabled={step !== ""}><span>{step ? "Wird eingetragen …" : "Auf die Warteliste"}</span>{step === "is-done" && <Check size={28} strokeWidth={3} aria-hidden="true" />}</button>
    <p className="wz-small wz-wide">Kostenlos, unverbindlich und ohne Konto.</p>
  </form>;
}

/** Sign-up with the city as a map to pick from. */
export function WaitlistForm({ source, place = "", children }: { source: string; /** Postal code picked at the start. */ place?: string; children: ReactNode }) {
  const [code, setCode] = useState(place);
  const [sent, setSent] = useState(false);
  const quarter = ZURICH.find(item => item.code === code), outside = !quarter && /^[1-9]\d{3}$/.test(code);
  const counted = useRef(false);
  useEffect(() => { if (!counted.current) { counted.current = true; countVisit(source); } }, [source]);
  return <div className="wz-hero">
    <div className="wz-intro">{children}</div>
    <fieldset className="wz-map" disabled={sent}>
      <legend>Tippe auf dein Quartier</legend>
      <div className="wz-tiles" style={{ gridTemplateColumns: `repeat(${ZURICH_COLUMNS}, minmax(0, 1fr))` }}>
        {ZURICH.map(item => <label key={item.code} style={{ gridRow: item.row, gridColumn: item.column, animationDelay: `${(Math.abs(item.row - 5) + Math.abs(item.column - 4)) * 45}ms` }}>
          <input type="radio" name="quarter" value={item.code} checked={code === item.code} onChange={() => setCode(item.code)} aria-label={`${item.code} ${item.name}`} /><b>{item.code}</b><span>{item.name.replace("mend", "men\u00add")}</span></label>)}
        <i aria-hidden="true" className="wz-lake" style={{ gridColumn: ZURICH_LAKE.column, gridRow: `${ZURICH_LAKE.row} / span ${ZURICH_LAKE.rows}` }}>See</i>
      </div>
      <p className="wz-picked" role="status">{quarter ? <><b>{quarter.code}</b> {quarter.name}</> : outside ? <><b>{code}</b> liegt ausserhalb der Stadt. Trag dich trotzdem ein.</> : "Vereinfachte Karte. Ausserhalb der Stadt gibst du einfach deine Postleitzahl ein."}</p>
    </fieldset>
    <WaitlistFields source={source} code={code} onCode={setCode} onSent={setSent} />
  </div>;
}

/** Opened from the confirmation mail. It needs a click, because some mail programs open every link by themselves. */
export function WaitlistConfirm({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState("");
  async function confirm() {
    setState("busy"); setError("");
    try { await post("/api/waitlist/confirm", { token }); setJoined(true); setState("done"); }
    catch (failure) { setError(errorText(failure, "Das hat nicht geklappt. Bitte versuche es noch einmal.")); setState("ask"); }
  }
  if (state !== "done") return <><h1>Noch ein Klick</h1><p>Bestätige deinen Platz auf der Warteliste. Wir schreiben dir höchstens einmal im Monat, abmelden kannst du dich jederzeit.</p>{error && <p role="alert" className="wl-error">{error}</p>}<div className="wl-actions"><button type="button" className="button button-lime" disabled={state === "busy"} onClick={() => void confirm()}>{state === "busy" ? "Wird bestätigt …" : "Platz bestätigen"}</button>{error && <Link className="text-action" href="/warteliste">Neu eintragen</Link>}</div></>;
  return <div role="status"><span className="wl-check" aria-hidden="true"><Check size={26} /></span><h1>Du bist auf der Warteliste</h1><p>Wir schreiben dir, wenn das erste Studio in Zürich startet, und sonst höchstens einmal im Monat.</p><p>Kennst du jemanden, der auch gern trainiert? Je mehr Leute dasselbe Studio wünschen, desto eher können wir dort anklopfen.</p><div className="wl-actions"><ShareLink path="/warteliste?von=empfehlung" text="Ein Fitness-Abo für mehrere Studios in Zürich, noch im Aufbau. Hier kannst du dein Wunschstudio nennen:" /><Link className="text-action" href="/spiel">Rätsel des Tages spielen</Link></div></div>;
}

export function WaitlistLeave({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState("");
  async function leave() {
    setState("busy"); setError("");
    try { await post("/api/waitlist/leave", { token }); setJoined(false); setState("done"); }
    catch (failure) { setError(errorText(failure, "Das hat nicht geklappt. Bitte versuche es noch einmal.")); setState("ask"); }
  }
  if (state === "done") return <div role="status"><h1>Du bist abgemeldet</h1><p>Deine Angaben sind gelöscht. Von der Warteliste bekommst du keine E-Mails mehr.</p></div>;
  return <><h1>Von der Warteliste abmelden</h1><p>Wir löschen deine E-Mail-Adresse, deine Postleitzahl und dein Wunschstudio.</p>{error && <p role="alert" className="wl-error">{error}</p>}<div className="wl-actions"><button type="button" className="button button-lime" disabled={state === "busy"} onClick={() => void leave()}>{state === "busy" ? "Wird gelöscht …" : "Abmelden"}</button></div></>;
}

/** What one training really costs. Works without an entry; nothing that is typed in leaves the device. */
export function CostCalculator({ source }: { source: string }) {
  const [price, setPrice] = useState("90");
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [visits, setVisits] = useState(6);
  const counted = useRef(false);
  const used = () => {
    if (counted.current) return;
    counted.current = true;
    void fetch("/api/waitlist/calculator", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source }), keepalive: true }).catch(() => undefined);
  };
  const cost = trainingCost(Number(price.replace(/[’'\s]/g, "").replace(",", ".")), period, visits);
  const cheaper = cost && cost.gymoraMonthly < cost.monthly - 0.005;
  return <div className="partner-form wl-calc">
    <label>Preis deines Abos in Franken<input inputMode="decimal" value={price} maxLength={9} onChange={event => { setPrice(event.target.value); used(); }} /></label>
    <fieldset className="wl-period"><legend>Dieser Preis gilt</legend>{([["month", "pro Monat"], ["year", "pro Jahr"]] as const).map(([value, label]) => <label key={value}><input type="radio" name="period" checked={period === value} onChange={() => { setPeriod(value); used(); }} /><span>{label}</span></label>)}</fieldset>
    <label><span className="wl-visits">Trainings pro Monat <b>{visits}</b></span><input type="range" min={1} max={MAX_VISITS} value={visits} onChange={event => { setVisits(Number(event.target.value)); used(); }} /></label>
    <div className="wl-result" role="status">{cost ? <>
      <span>Ein Training kostet dich</span><strong>{formatMoney(cost.perVisit, "CHF")}</strong>
      <p>Mit Gymora wären es <b>{formatMoney(cost.gymoraPerVisit, "CHF")}</b>, also {cheaper ? "weniger" : Math.abs(cost.gymoraMonthly - cost.monthly) < 0.005 ? "gleich viel" : "mehr"} als heute.{!cheaper && (cost.cheaperFrom ? ` Günstiger als dein jetziges Abo wäre es ab ${cost.cheaperFrom} Trainings im Monat.` : " Dein jetziges Abo bleibt günstiger, egal wie oft du trainierst.")}</p>
    </> : <p>Gib einen Preis in Franken ein, zum Beispiel 90.</p>}</div>
    <p className="fine-print">Gerechnet mit dem Beispieltarif von Gymora: {formatMoney(EXAMPLE_PLAN.price, "CHF")} pro Monat, {formatMoney(EXAMPLE_PLAN.reward, "CHF")} Guthaben pro gültigem Trainingstag, abgezogen von der nächsten Rechnung. Einschreibegebühren und Rabatte deines Studios sind nicht berücksichtigt.</p>
  </div>;
}
