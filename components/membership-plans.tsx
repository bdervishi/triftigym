"use client";
import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/format";
import { BALANCE_VALID_MONTHS, MINIMUM_AGE, TERMS_VERSION } from "@/lib/legal";

type Plan = { id: string; name: string; description: string | null; price: number; currency: string; reward_per_visit: number; max_reward: number; minimum_session_minutes: number };
type Membership = { status: string; currentPeriodEnd: string | null; planName: string | null; cancelAt?: string | null; manageable?: boolean };
const day = (value: string) => new Date(value).toLocaleDateString("de-CH");
const statusLabel: Record<string, string> = { active: "Aktiv", trialing: "Testphase", past_due: "Zahlung offen", paused: "Pausiert" };

/** Member overview: shows the current membership or lets the member book a plan through Stripe Checkout. */
export function MembershipPlans({ onChanged }: { onChanged?: () => void }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [salesOpen, setSalesOpen] = useState(true);
  const [vat, setVat] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [age, setAge] = useState<"" | "adult" | "guardian_consent">("");
  const [terms, setTerms] = useState(false);
  const [chosen, setChosen] = useState<Plan | null>(null);
  const consent = useRef<HTMLFormElement>(null);
  useEffect(() => { if (chosen) consent.current?.scrollIntoView({ block: "center" }); }, [chosen]);
  const [returned, setReturned] = useState<"success" | "cancelled" | "ending" | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const state = params.get("membership");
    if (state === "success" || state === "cancelled" || state === "ending") {
      setReturned(state);
      params.delete("membership");
      window.history.replaceState(null, "", window.location.pathname + (params.toString() ? `?${params}` : ""));
    }
  }, []);
  const card = useRef<HTMLElement>(null);
  // Back from the cancellation: the card sits further down on the profile page.
  useEffect(() => { if (returned === "ending" && membership) card.current?.scrollIntoView({ block: "start" }); }, [returned, membership]);
  const mounted = useRef(true);
  const onChangedRef = useRef(onChanged);
  useEffect(() => { onChangedRef.current = onChanged; });
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/billing/plans", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!mounted.current) return;
      setPlans(body.plans); setSalesOpen(body.salesOpen !== false); setVat(body.vatPercent ?? null); setMembership(body.membership); setError("");
    } catch (failure) { if (mounted.current) setError(failure instanceof Error && failure.message ? failure.message : "Tarife konnten nicht geladen werden."); }
  }, []);
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);
  // The webhook reports a new membership or a cancellation a few seconds after Stripe: poll for up to a minute.
  const waiting = returned === "success" ? !membership : returned === "ending" && Boolean(membership) && !membership?.cancelAt;
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = window.setInterval(() => { if (++tries > 15) window.clearInterval(timer); void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);
  const hadMembership = useRef(false);
  useEffect(() => { if (membership && !hadMembership.current && returned === "success") onChangedRef.current?.(); hadMembership.current = Boolean(membership); }, [membership, returned]);
  async function manage(action: "portal" | "cancel") {
    setPending(action); setError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Die Abo-Verwaltung konnte nicht geöffnet werden.");
      window.location.assign(body.url);
    } catch (failure) { setError(errorText(failure, "Die Abo-Verwaltung konnte nicht geöffnet werden.")); setPending(""); }
  }
  async function book(planId: string) {
    setPending(planId); setError("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, termsVersion: TERMS_VERSION, age }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Der Bezahlvorgang konnte nicht gestartet werden.");
      window.location.assign(body.url);
    } catch (failure) { setError(errorText(failure, "Der Bezahlvorgang konnte nicht gestartet werden.")); setPending(""); }
  }
  return <section ref={card} className="portal-card membership-plans" id="abo" style={{ marginBottom: 24, scrollMarginTop: 88 }}>
    {returned === "success" && !membership && <p role="status" className="form-message">Danke! Die Zahlung ist bei Stripe eingegangen. Deine Mitgliedschaft wird aktiviert, sobald Stripe sie bestätigt – das dauert meist wenige Sekunden.</p>}
    {returned === "cancelled" && !membership && <p role="status" className="form-message">Der Bezahlvorgang wurde abgebrochen. Es wurde nichts belastet.</p>}
    {waiting && returned === "ending" && <p role="status" className="form-message">Deine Kündigung ist bei Stripe eingegangen. Sie erscheint hier in wenigen Sekunden.</p>}
    {error && <p role="alert" className="form-message error">{error}</p>}
    {membership ? <div>
      <h3>Deine Mitgliedschaft{membership.planName ? `: ${membership.planName}` : ""}</h3>
      <p>Status: <b>{membership.cancelAt ? "Gekündigt" : statusLabel[membership.status] ?? membership.status}</b>{membership.cancelAt ? ` · endet am ${day(membership.cancelAt)}` : membership.currentPeriodEnd ? ` · verlängert sich am ${day(membership.currentPeriodEnd)}` : ""}</p>
      {membership.cancelAt && <p className="fine-print">Bis dahin kannst du wie gewohnt trainieren und Rewards sammeln. Du kannst die Kündigung in der Abo-Verwaltung zurücknehmen.</p>}
      {membership.status === "past_due" && <p className="fine-print">Deine letzte Zahlung ist fehlgeschlagen. Check-ins sind erst wieder möglich, wenn die Zahlung bei Stripe erfolgreich war.{membership.manageable ? " Hinterlege dafür in der Abo-Verwaltung ein gültiges Zahlungsmittel." : ""}</p>}
      {membership.manageable && <div className="membership-manage"><button className="button button-lime" disabled={Boolean(pending)} onClick={() => void manage("portal")}>{pending === "portal" ? "Weiter zu Stripe …" : membership.status === "past_due" ? "Zahlungsmittel aktualisieren" : "Abo verwalten"}</button>
        {!membership.cancelAt && <button className="button button-outline" disabled={Boolean(pending)} onClick={() => void manage("cancel")}>{pending === "cancel" ? "Weiter zu Stripe …" : "Abo kündigen"}</button>}
        <p className="fine-print">{membership.cancelAt ? "Kündigung zurücknehmen" : "Kündigen"}, Zahlungsmittel ändern und Rechnungen ansehen – sicher bei Stripe. Aus der Abo-Verwaltung kommst du über den Link „Zurück“ wieder zu Gymora.</p></div>}
      <p className="fine-print">Zum Einchecken den QR-Code am Empfang deines Gyms scannen oder unter „Trainings“ den Code darunter eintippen.</p>
    </div> : plans === null && !error ? <p role="status">Tarife werden geladen …</p> : !salesOpen ? <div>
      <h3>Abos sind noch nicht buchbar</h3>
      <p>Wir bauen das Netz in Zürich gerade auf, noch ist kein Studio dabei. Trag dich auf der Warteliste ein, dann schreiben wir dir zum Start.</p>
      <Link className="button button-lime" href="/warteliste?von=app">Auf die Warteliste</Link>
    </div> : <div>
      <h3>Wähle deine Mitgliedschaft</h3>
      {plans?.length ? <><div className="membership-plan-grid">{plans.map(plan => <article key={plan.id} className="membership-plan">
        <h4>{plan.name}</h4>
        <p className="membership-plan-price"><b>{formatMoney(Number(plan.price), plan.currency)}</b> / Monat{vat != null && <small>inkl. MWST</small>}</p>
        {plan.description && <p>{plan.description}</p>}
        <ul>
          <li>{formatMoney(Number(plan.reward_per_visit), plan.currency)} Reward pro gültigem Trainingstag</li>
          <li>Bis zu {formatMoney(Number(plan.max_reward), plan.currency)} pro Monat</li>
          <li>Mindestens {plan.minimum_session_minutes} Minuten Training</li>
        </ul>
        <button className="button button-lime" disabled={Boolean(pending)} aria-pressed={chosen?.id === plan.id} onClick={() => setChosen(plan)}>{chosen?.id === plan.id ? "Ausgewählt" : "Abo auswählen"}</button>
      </article>)}</div>
        {chosen && <form className="membership-consent" ref={consent} onSubmit={event => { event.preventDefault(); void book(chosen.id); }}>
          <h4>{chosen.name} für {formatMoney(Number(chosen.price), chosen.currency)} pro Monat</h4>
          <p className="fine-print">Verlängert sich jeden Monat, bis du kündigst. Kündigen kannst du jederzeit auf das Ende des bezahlten Monats.</p>
          <fieldset><legend>Dein Alter</legend>
            <label><input type="radio" name="age" required checked={age === "adult"} onChange={() => setAge("adult")} /><span>Ich bin mindestens 18 Jahre alt.</span></label>
            <label><input type="radio" name="age" required checked={age === "guardian_consent"} onChange={() => setAge("guardian_consent")} /><span>Ich bin {MINIMUM_AGE} oder 17 und habe die Zustimmung meiner Eltern oder meiner gesetzlichen Vertretung.</span></label>
          </fieldset>
          <label><input type="checkbox" name="terms" required checked={terms} onChange={event => setTerms(event.target.checked)} /><span>Ich akzeptiere die <a href="/agb" target="_blank" rel="noopener">AGB</a> und habe den <a href="/privacy" target="_blank" rel="noopener">Datenschutzhinweis</a> gelesen.</span></label>
          <button className="button button-lime" disabled={Boolean(pending) || !age || !terms}>{pending ? "Weiter zu Stripe …" : "Weiter zur Zahlung"}</button>
          {(!age || !terms) && <p className="fine-print">{!age && !terms ? "Gib dein Alter an und akzeptiere die AGB." : !age ? "Gib dein Alter an." : "Akzeptiere die AGB."}</p>}
        </form>}</> : <p>Aktuell ist kein Tarif online buchbar. Bitte versuche es später erneut.</p>}
      <p className="fine-print">Die Zahlung läuft über Stripe. Das Abo verlängert sich monatlich; Rewards gibt es nur für bestätigte Trainings. Dein Guthaben wird automatisch von der nächsten Monatsrechnung abgezogen, höchstens bis zum Rechnungsbetrag; der Rest bleibt für den Folgemonat stehen. Endet dein Abo, bleibt es noch {BALANCE_VALID_MONTHS} Monate gültig.</p>
    </div>}
  </section>;
}
