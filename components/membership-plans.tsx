"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";

type Plan = { id: string; name: string; description: string | null; price: number; currency: string; reward_per_visit: number; max_reward: number; minimum_session_minutes: number };
type Membership = { status: string; currentPeriodEnd: string | null; planName: string | null; cancelAt?: string | null; manageable?: boolean };
const day = (value: string) => new Date(value).toLocaleDateString("de-CH");
const statusLabel: Record<string, string> = { active: "Aktiv", trialing: "Testphase", past_due: "Zahlung offen", paused: "Pausiert" };

/** Member overview: shows the current membership or lets the member book a plan through Stripe Checkout. */
export function MembershipPlans({ onChanged }: { onChanged?: () => void }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [vat, setVat] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const state = params.get("membership");
    if (state === "success" || state === "cancelled") {
      setReturned(state);
      params.delete("membership");
      window.history.replaceState(null, "", window.location.pathname + (params.toString() ? `?${params}` : ""));
    }
  }, []);
  const mounted = useRef(true);
  const onChangedRef = useRef(onChanged);
  useEffect(() => { onChangedRef.current = onChanged; });
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/billing/plans", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!mounted.current) return;
      setPlans(body.plans); setVat(body.vatPercent ?? null); setMembership(body.membership); setError("");
    } catch (failure) { if (mounted.current) setError(failure instanceof Error && failure.message ? failure.message : "Tarife konnten nicht geladen werden."); }
  }, []);
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);
  // After a successful checkout the webhook activates the membership a few seconds later: poll for up to a minute.
  useEffect(() => {
    if (returned !== "success" || membership) return;
    let tries = 0;
    const timer = window.setInterval(() => { if (++tries > 15) window.clearInterval(timer); void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [returned, membership, load]);
  const hadMembership = useRef(false);
  useEffect(() => { if (membership && !hadMembership.current && returned === "success") onChangedRef.current?.(); hadMembership.current = Boolean(membership); }, [membership, returned]);
  async function manage() {
    setPending("portal"); setError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Die Abo-Verwaltung konnte nicht geöffnet werden.");
      window.location.assign(body.url);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Die Abo-Verwaltung konnte nicht geöffnet werden."); setPending(""); }
  }
  async function book(planId: string) {
    setPending(planId); setError("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Der Bezahlvorgang konnte nicht gestartet werden.");
      window.location.assign(body.url);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Der Bezahlvorgang konnte nicht gestartet werden."); setPending(""); }
  }
  return <section className="portal-card membership-plans" id="abo" style={{ marginBottom: 24 }}>
    {returned === "success" && !membership && <p role="status" className="form-message">Danke! Die Zahlung ist bei Stripe eingegangen. Deine Mitgliedschaft wird aktiviert, sobald Stripe sie bestätigt – das dauert meist wenige Sekunden.</p>}
    {returned === "cancelled" && !membership && <p role="status" className="form-message">Der Bezahlvorgang wurde abgebrochen. Es wurde nichts belastet.</p>}
    {error && <p role="alert" className="form-message error">{error}</p>}
    {membership ? <div>
      <h3>Deine Mitgliedschaft{membership.planName ? `: ${membership.planName}` : ""}</h3>
      <p>Status: <b>{membership.cancelAt ? "Gekündigt" : statusLabel[membership.status] ?? membership.status}</b>{membership.cancelAt ? ` · endet am ${day(membership.cancelAt)}` : membership.currentPeriodEnd ? ` · verlängert sich am ${day(membership.currentPeriodEnd)}` : ""}</p>
      {membership.cancelAt && <p className="fine-print">Bis dahin kannst du wie gewohnt trainieren und Rewards sammeln. Du kannst die Kündigung in der Abo-Verwaltung zurücknehmen.</p>}
      {membership.status === "past_due" && <p className="fine-print">Deine letzte Zahlung ist fehlgeschlagen. Check-ins sind erst wieder möglich, wenn die Zahlung bei Stripe erfolgreich war.{membership.manageable ? " Hinterlege dafür in der Abo-Verwaltung ein gültiges Zahlungsmittel." : ""}</p>}
      {membership.manageable && <div className="membership-manage"><button className="button button-lime" disabled={Boolean(pending)} onClick={() => void manage()}>{pending === "portal" ? "Weiter zu Stripe …" : membership.status === "past_due" ? "Zahlungsmittel aktualisieren" : "Abo verwalten"}</button><p className="fine-print">Kündigen, Zahlungsmittel ändern und Rechnungen ansehen – sicher bei Stripe.</p></div>}
      <p className="fine-print">Zum Einchecken den QR-Code am Empfang deines Gyms scannen oder unter „Trainings“ den Code darunter eintippen.</p>
    </div> : plans === null && !error ? <p role="status">Tarife werden geladen …</p> : <div>
      <h3>Wähle deine Mitgliedschaft</h3>
      {plans?.length ? <div className="membership-plan-grid">{plans.map(plan => <article key={plan.id} className="membership-plan">
        <h4>{plan.name}</h4>
        <p className="membership-plan-price"><b>{formatMoney(Number(plan.price), plan.currency)}</b> / Monat{vat != null && <small>inkl. MWST</small>}</p>
        {plan.description && <p>{plan.description}</p>}
        <ul>
          <li>{formatMoney(Number(plan.reward_per_visit), plan.currency)} Reward pro gültigem Trainingstag</li>
          <li>Bis zu {formatMoney(Number(plan.max_reward), plan.currency)} pro Monat</li>
          <li>Mindestens {plan.minimum_session_minutes} Minuten Training</li>
        </ul>
        <button className="button button-lime" disabled={Boolean(pending)} onClick={() => void book(plan.id)}>{pending === plan.id ? "Weiter zu Stripe …" : "Abo abschliessen"}</button>
      </article>)}</div> : <p>Aktuell ist kein Tarif online buchbar. Bitte versuche es später erneut.</p>}
      <p className="fine-print">Die Zahlung läuft über Stripe. Das Abo verlängert sich monatlich; Rewards gibt es nur für bestätigte Trainings. Dein Guthaben wird automatisch von der nächsten Monatsrechnung abgezogen, höchstens bis zum Rechnungsbetrag; der Rest bleibt für den Folgemonat stehen.</p>
    </div>}
  </section>;
}
