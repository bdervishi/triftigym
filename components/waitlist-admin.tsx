"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Card, EmptyState, KpiGrid, PageHeader, Progress, RankList, ScrollArea, Skeleton } from "@/components/portal/ui";
import { WaitlistNewsCard } from "@/components/waitlist-news-card";
import { usePresentation } from "@/components/presentation-context";
import { WAITLIST_GOAL, waitlistFigures, type CalculatorUse, type WaitlistEntry } from "@/lib/domain/waitlist";
import { errorText } from "@/lib/error-text";
import { formatDate, formatNumber } from "@/lib/portal/format";

type Data = { entries: WaitlistEntry[]; calculatorUses: CalculatorUse[]; salesOpen: boolean | null };

/** Waiting list for the start: who is on it, which studios are wished for, and the switch for selling subscriptions. */
export function WaitlistAdmin() {
  const presenting = usePresentation();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/waitlist", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body); setError("");
    } catch (failure) { setError(errorText(failure, "Die Warteliste konnte nicht geladen werden.")); }
  }, []);
  useEffect(() => { if (!presenting) void load(); }, [load, presenting]);
  async function setSales(open: boolean) {
    if (!window.confirm(open ? "Abo-Verkauf öffnen? Mitglieder können dann sofort kostenpflichtig buchen. Das passt erst, wenn ein Partner-Studio bereit ist." : "Abo-Verkauf pausieren? Laufende Abos bleiben unverändert.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/sales", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error);
      await load();
    } catch (failure) { setError(errorText(failure, "Die Änderung konnte nicht gespeichert werden.")); }
    finally { setBusy(false); }
  }
  const header = <PageHeader title="Warteliste" description="Interessierte für den Start in Zürich. Es zählt nur, wer die E-Mail-Adresse bestätigt hat." />;
  if (presenting) return <div className="ui-page">{header}<Card><EmptyState title="In der Vorführung ausgeblendet">Die Warteliste enthält echte E-Mail-Adressen und erscheint nur in den Live-Daten.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Card>{error ? <p role="alert" className="ui-error-text">{error}</p> : <Skeleton />}</Card></div>;
  const figures = waitlistFigures(data.entries, data.calculatorUses);
  return <div className="ui-page">{header}
    {error && <p role="alert" className="ui-error-text">{error}</p>}
    <KpiGrid items={[
      { label: "Bestätigt", value: formatNumber(figures.confirmed), hint: <><Progress value={figures.confirmed} max={WAITLIST_GOAL} label="Bestätigte Einträge" /> Ziel {WAITLIST_GOAL}</> },
      { label: "Mit Wunschstudio", value: formatNumber(figures.withWish), hint: "von den Bestätigten" },
      { label: "Noch nicht bestätigt", value: formatNumber(figures.open), hint: "werden nach 14 Tagen gelöscht" },
      { label: "Rechner benutzt", value: formatNumber(figures.calculatorUses), hint: `${formatNumber(figures.viaCalculator)} Einträge daraus${figures.calculatorShare === null ? "" : ` (${formatNumber(figures.calculatorShare, 1)} %)`}` },
    ]} />
    <Card className="wa-sales" title={<>Abo-Verkauf {data.salesOpen === null ? <Badge tone="warn">Stand unbekannt</Badge> : data.salesOpen ? <Badge tone="good">Offen</Badge> : <Badge>Pausiert</Badge>}</>}>
      <p className="ui-muted">{data.salesOpen ? "Mitglieder können Abos buchen, und die Startseite führt zur Anmeldung." : "Niemand kann ein neues Abo buchen, und die Startseite führt zur Warteliste. Öffne den Verkauf, sobald das erste Partner-Studio bereit ist. Laufende Abos sind nicht betroffen."}</p>
      {data.salesOpen !== null && <div className="ui-actions"><button className={`ui-btn ${data.salesOpen ? "ui-btn-ghost" : "ui-btn-primary"}`} disabled={busy} onClick={() => void setSales(!data.salesOpen)}>{busy ? "Speichern …" : data.salesOpen ? "Verkauf pausieren" : "Verkauf öffnen"}</button></div>}
    </Card>
    <div className="ui-grid-3 wa-ranks">
      <Card title="Wunschstudios"><RankList items={figures.wishes.slice(0, 15)} /></Card>
      <Card title="Herkunft"><RankList items={figures.sources.slice(0, 15)} /><p className="ui-muted">Die Herkunft steht im Link hinter «?von=», zum Beispiel <code>/warteliste?von=reddit</code>.</p></Card>
      <Card title="Postleitzahlen"><RankList items={figures.places.slice(0, 15)} /></Card>
    </div>
    <WaitlistNewsCard />
    <Card title="Einträge">
      {data.entries.length ? <ScrollArea label="Einträge der Warteliste" className="wa-table"><table><thead><tr><th>E-Mail</th><th>PLZ</th><th>Wunschstudio</th><th>Herkunft</th><th>Eingetragen</th><th>Stand</th></tr></thead>
        <tbody>{data.entries.slice(0, 200).map(entry => <tr key={entry.id}><td>{entry.email}</td><td>{entry.postal_code}</td><td>{entry.wish ?? "—"}</td><td>{entry.source}</td><td>{formatDate(entry.created_at)}</td><td>{entry.confirmed_at ? <Badge tone="good">Bestätigt</Badge> : <Badge>Offen</Badge>}</td></tr>)}</tbody></table>{data.entries.length > 200 && <p className="ui-muted">Hier stehen die neuesten 200. Die Zahlen oben zählen alle.</p>}</ScrollArea>
        : <EmptyState title="Noch keine Einträge">Gib den Link gymora.ch/warteliste weiter.</EmptyState>}
    </Card>
  </div>;
}
