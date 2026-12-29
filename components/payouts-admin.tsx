"use client";

import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useState } from "react";
import { Card, DefinitionList, ScrollArea, Skeleton } from "@/components/portal/ui";
import { formatDate, formatMoney, formatNumber } from "@/lib/portal/format";

type Figures = { month: string; payments: number; collected: number; refunded: number; vat: number; fees: number; net: number; pool_percent: number; visit_amount: number; pool: number; visits: number; visit_rate: number; total: number };
type Preview = Figures & { complete: boolean; gyms: { gym_id: string; name: string; visits: number }[] };
type Run = Figures & { id: string; paid: number };
type Overview = { settings: { pool_percent: number; visit_amount: number }; runs: Run[]; preview: Preview | null; previewError: string };

const monthName = (month: string) => new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`));
const minus = (value: number) => value ? `− ${formatMoney(value)}` : formatMoney(0);

async function send(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/payouts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Das hat nicht geklappt.");
}
const reason = (failure: unknown) => errorText(failure, "Das hat nicht geklappt.");

/** Monthly studio settlement: preview from Stripe and the visits, closing, and the two settings behind it. */
export function PayoutsAdmin({ onSaved }: { onSaved: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/payouts", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body); setError("");
    } catch (failure) { setError(reason(failure)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function act(body: Record<string, unknown>, question?: string) {
    if (question && !window.confirm(question)) return;
    setPending(true); setMessage("");
    try { await send(body); onSaved(); } catch (failure) { setMessage(reason(failure)); }
    await load(); setPending(false);
  }

  if (error && !data) return <Card title="Studio-Abrechnung"><p role="alert" className="ui-error-text">{error}</p></Card>;
  if (!data) return <Card title="Studio-Abrechnung"><Skeleton /></Card>;
  const { settings, runs, preview } = data;
  const reduced = preview && preview.visits > 0 && Number(preview.visit_rate) < Number(preview.visit_amount);
  return <>
    {(message || error) && <p role="alert" className="ui-error-text">{message || error}</p>}
    <div className="ui-grid-2-1">
      <Card title={preview ? `${preview.complete ? "Abrechnung" : "Vorschau"} ${monthName(preview.month)}` : "Nächste Abrechnung"}>
        {preview ? <>
          <DefinitionList items={[
            { label: `Abo-Zahlungen (${formatNumber(preview.payments)})`, value: formatMoney(preview.collected) },
            { label: "Rückerstattungen", value: minus(Number(preview.refunded)) },
            { label: "MWST in den Zahlungen", value: minus(Number(preview.vat)) },
            { label: "Stripe-Gebühren", value: minus(Number(preview.fees)) },
            { label: "Verfügbar", value: <b>{formatMoney(preview.net)}</b> },
            { label: `Topf für Studios (${formatNumber(preview.pool_percent, 2)} %)`, value: formatMoney(preview.pool) },
            { label: "Gültige Besuche", value: formatNumber(preview.visits) },
            { label: "Pro Besuch", value: formatMoney(preview.visit_rate) },
            { label: "Total an Studios", value: <b>{formatMoney(preview.total)}</b> },
            { label: "Bleibt Gymora", value: formatMoney(Number(preview.net) - Number(preview.total)) },
          ]} />
          {reduced && <p className="ui-note">Der Topf reicht nicht für {formatMoney(preview.visit_amount)} pro Besuch. Alle Studios erhalten gleich viel: {formatMoney(preview.visit_rate)}.</p>}
          {preview.gyms.length > 0 && <ul className="payout-gyms">{preview.gyms.map(gym => <li key={gym.gym_id}><span>{gym.name}</span><span>{formatNumber(gym.visits)} {gym.visits === 1 ? "Besuch" : "Besuche"}</span><b>{formatMoney(gym.visits * Number(preview.visit_rate))}</b></li>)}</ul>}
          {preview.complete
            ? <button className="ui-btn ui-btn-primary" disabled={pending} onClick={() => void act({ action: "close", month: preview.month, expectedTotal: Number(preview.total) }, `${monthName(preview.month)} mit ${formatMoney(preview.total)} an die Studios abschliessen? Überwiesen wird dabei nichts.`)}>Monat abschliessen</button>
            : <p className="ui-muted">Der Monat läuft noch, die Zahlen ändern sich. Abschliessen geht ab dem ersten Tag des Folgemonats.</p>}
        </> : <p className={data.previewError ? "ui-error-text" : "ui-muted"}>{data.previewError || (runs.length ? "Alle Monate sind abgeschlossen." : "Es gibt noch keine Abos und keine Besuche.")}</p>}
      </Card>
      <Card title="Vergütung">
        <form key={`${settings.pool_percent}-${settings.visit_amount}`} className="partner-form" onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void act({ action: "settings", visitAmount: Number(values.get("visit")), poolPercent: Number(values.get("pool")) });
        }}>
          <label>CHF pro gültigem Besuch<input type="number" name="visit" min={0} max={1000} step="0.05" required defaultValue={String(settings.visit_amount)} /></label>
          <label>Topf in % der verfügbaren Einnahmen<input type="number" name="pool" min={0} max={100} step="0.5" required defaultValue={String(settings.pool_percent)} /></label>
          <p className="ui-muted">Gilt für alle Monate, die noch nicht abgeschlossen sind. Reicht der Topf nicht, sinkt der Betrag pro Besuch für alle Studios gleich. Die Rewards der Mitglieder ändern sich dadurch nie.</p>
          <div className="ui-actions"><button className="ui-btn ui-btn-ghost" disabled={pending}>Speichern</button></div>
        </form>
      </Card>
    </div>
    {runs.length > 0 && <Card title="Abgeschlossene Monate" flush className="payout-runs"><ScrollArea label="Abgeschlossene Monate"><table className="ui-table">
      <thead><tr><th>Monat</th><th>Verfügbar</th><th>Topf</th><th>Besuche</th><th>Pro Besuch</th><th>An Studios</th><th>Bleibt Gymora</th><th><span className="sr-only">Export</span></th></tr></thead>
      <tbody>{runs.map((run, index) => <tr key={run.id}>
        <td>{monthName(run.month)}</td><td>{formatMoney(run.net)}</td><td>{formatMoney(run.pool)}</td><td>{formatNumber(run.visits)}</td><td>{formatMoney(run.visit_rate)}</td><td>{formatMoney(run.total)}</td><td>{formatMoney(Number(run.net) - Number(run.total))}</td>
        <td>{index === 0 && run.paid === 0 && <button className="ui-btn ui-btn-ghost" disabled={pending} onClick={() => void act({ action: "reopen", month: run.month }, `Abrechnung ${monthName(run.month)} zurücknehmen? Die Auszahlungen dieses Monats werden gelöscht und neu berechnet.`)}>Zurücknehmen</button>}</td>
      </tr>)}</tbody>
    </table></ScrollArea></Card>}
  </>;
}

/** Row action on one studio's payout: note the bank transfer, or take the note back. */
export function PayoutPaidAction({ id, status, amount, currency, paidAt, onSaved }: { id: string; status: string; amount: unknown; currency: unknown; paidAt: unknown; onSaved: () => void }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const paid = status === "paid";
  async function toggle() {
    setPending(true); setMessage("");
    try { await send({ action: "paid", payoutId: id, paid: !paid }); onSaved(); } catch (failure) { setMessage(reason(failure)); setPending(false); }
  }
  return <div className="payout-paid">
    <p className="ui-muted">{paid ? `Am ${formatDate(paidAt)} als überwiesen markiert.` : `Zuerst ${formatMoney(amount, currency)} im E-Banking überweisen, dann hier markieren. Das Studio sieht den Status.`}</p>
    <div className="ui-actions"><button className={`ui-btn ${paid ? "ui-btn-ghost" : "ui-btn-primary"}`} disabled={pending} onClick={() => void toggle()}>{paid ? "Markierung zurücknehmen" : "Als überwiesen markieren"}</button></div>
    {message && <p role="alert" className="ui-error-text">{message}</p>}
  </div>;
}
