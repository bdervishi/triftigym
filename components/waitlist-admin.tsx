"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Trash2 } from "lucide-react";
import { Badge, Card, EmptyState, KpiGrid, PageHeader, Progress, RankList, ScrollArea, Skeleton } from "@/components/portal/ui";
import { WaitlistLinksCard } from "@/components/waitlist-links-card";
import { WaitlistNewsCard } from "@/components/waitlist-news-card";
import { usePresentation } from "@/components/presentation-context";
import { MIN_VISITS_FOR_SHARE, WAITLIST_GOAL, waitlistChannels, waitlistFigures, type CalculatorUse, type WaitlistEntry, type WaitlistVisit } from "@/lib/domain/waitlist";
import { errorText } from "@/lib/error-text";
import { formatDate, formatNumber } from "@/lib/portal/format";

type Data = { entries: WaitlistEntry[]; calculatorUses: CalculatorUse[]; visits: WaitlistVisit[] | null; salesOpen: boolean | null };

/** Waiting list for the start: who is on it, which studios are wished for, and the switch for selling subscriptions. */
export function WaitlistAdmin() {
  const presenting = usePresentation();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [entryNote, setEntryNote] = useState<{ text: string; failed?: boolean } | null>(null);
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
  async function remove(entry: WaitlistEntry) {
    if (!window.confirm(`${entry.email} von der Warteliste löschen? Das lässt sich nicht rückgängig machen.`)) return;
    setBusy(true); setEntryNote(null);
    try {
      const response = await fetch("/api/admin/waitlist", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error);
      setData(old => old && { ...old, entries: old.entries.filter(item => item.id !== entry.id) });
      setEntryNote({ text: "Eintrag gelöscht." });
    } catch (failure) { setEntryNote({ text: errorText(failure, "Der Eintrag konnte nicht gelöscht werden."), failed: true }); }
    finally { setBusy(false); }
  }
  const header = <PageHeader title="Warteliste" description="Interessierte für den Start in Zürich. Es zählt nur, wer die E-Mail-Adresse bestätigt hat." />;
  if (presenting) return <div className="ui-page">{header}<Card><EmptyState title="In der Vorführung ausgeblendet">Die Warteliste enthält echte E-Mail-Adressen und erscheint nur in den Live-Daten.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Card>{error ? <p role="alert" className="ui-error-text">{error}</p> : <Skeleton />}</Card></div>;
  const figures = waitlistFigures(data.entries, data.calculatorUses);
  const channels = waitlistChannels(data.entries, data.calculatorUses, data.visits);
  const needle = search.trim().toLowerCase();
  const found = needle ? data.entries.filter(entry => `${entry.email} ${entry.postal_code} ${entry.wish ?? ""} ${entry.source}`.toLowerCase().includes(needle)) : data.entries;
  return <div className="ui-page">{header}
    {error && <p role="alert" className="ui-error-text">{error}</p>}
    <KpiGrid items={[
      { label: "Bestätigt", value: formatNumber(figures.confirmed), hint: <><Progress value={figures.confirmed} max={WAITLIST_GOAL} label="Bestätigte Einträge" /> Ziel {WAITLIST_GOAL} · {formatNumber(figures.lastWeek)} in den letzten 7 Tagen · {formatNumber(figures.viaGame)} aus dem Spiel</> },
      { label: "Mit Wunschstudio", value: formatNumber(figures.withWish), hint: "von den Bestätigten" },
      { label: "Noch nicht bestätigt", value: formatNumber(figures.open), hint: "werden nach 14 Tagen gelöscht" },
      { label: "Rechner benutzt", value: formatNumber(figures.calculatorUses), hint: `${formatNumber(figures.viaCalculator)} Einträge daraus${figures.calculatorShare === null ? "" : ` (${formatNumber(figures.calculatorShare, 1)} %)`}` },
    ]} />
    <Card className="wa-sales" title={<>Abo-Verkauf {data.salesOpen === null ? <Badge tone="warn">Stand unbekannt</Badge> : data.salesOpen ? <Badge tone="good">Offen</Badge> : <Badge>Pausiert</Badge>}</>}>
      <p className="ui-muted">{data.salesOpen ? "Mitglieder können Abos buchen, und die Startseite führt zur Anmeldung." : "Niemand kann ein neues Abo buchen, und die Startseite führt zur Warteliste. Öffne den Verkauf, sobald das erste Partner-Studio bereit ist. Laufende Abos sind nicht betroffen."}</p>
      {data.salesOpen !== null && <div className="ui-actions"><button className={`ui-btn ${data.salesOpen ? "ui-btn-ghost" : "ui-btn-primary"}`} disabled={busy} onClick={() => void setSales(!data.salesOpen)}>{busy ? "Speichern …" : data.salesOpen ? "Verkauf pausieren" : "Verkauf öffnen"}</button></div>}
    </Card>
    <div className="ui-grid-2 wa-ranks">
      <Card title="Wunschstudios"><RankList items={figures.wishes.slice(0, 15).map(wish => ({ ...wish, sub: <Link href={`/admin/leads?studio=${encodeURIComponent(wish.label)}&stimmen=${wish.value}`}>Ansprechen</Link> }))} /></Card>
      <Card title="Postleitzahlen"><RankList items={figures.places.slice(0, 15)} /></Card>
    </div>
    <WaitlistLinksCard />
    <Card title="Was die Kanäle bringen" className="wa-channels">
      {channels.length ? <ScrollArea label="Kanäle" className="wa-table"><table><thead><tr><th>Kanal</th>{data.visits && <th className="is-right">Aufrufe</th>}<th className="is-right">Rechner</th><th className="is-right">Bestätigt</th><th className="is-right">Aus dem Spiel</th><th className="is-right">Aus der Stadt</th>{data.visits && <th className="is-right">Anteil</th>}</tr></thead>
        <tbody>{channels.slice(0, 30).map(channel => <tr key={channel.name}><td><b>{channel.name}</b></td>{data.visits && <td className="is-right">{formatNumber(channel.visits)}</td>}<td className="is-right">{formatNumber(channel.calculator)}</td><td className="is-right">{formatNumber(channel.confirmed)}</td><td className="is-right">{formatNumber(channel.game)}</td><td className="is-right">{formatNumber(channel.city)}</td>{data.visits && <td className="is-right">{channel.share === null ? "—" : `${formatNumber(channel.share, 1)} %`}</td>}</tr>)}</tbody></table></ScrollArea>
        : <EmptyState title="Noch keine Daten">Sobald jemand einen deiner Links öffnet, steht der Kanal hier.</EmptyState>}
      <p className="ui-muted">{data.visits ? `Anteil: bestätigte Einträge pro Aufruf der Warteliste, ab ${MIN_VISITS_FOR_SHARE} Aufrufen. Wer die Seite zweimal öffnet, zählt zweimal. Im Spiel zählt als Aufruf, wer das Formular antippt.` : "Die Aufrufe zählen, sobald die Migration 0045 eingespielt ist."}</p>
    </Card>
    <WaitlistNewsCard />
    <Card title="Einträge">
      {data.entries.length ? <>
        {data.entries.length > 5 && <label className="ui-search wa-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Einträge suchen</span><input type="search" placeholder="E-Mail, Studio, PLZ …" value={search} onChange={event => setSearch(event.target.value)} /></label>}
        {entryNote && <p role={entryNote.failed ? "alert" : "status"} className={entryNote.failed ? "ui-error-text" : "ui-note"}>{entryNote.text}</p>}
        {found.length ? <ScrollArea label="Einträge der Warteliste" className="wa-table wa-entries"><table><thead><tr><th>E-Mail</th><th>PLZ</th><th>Wunschstudio</th><th>Herkunft</th><th>Eingetragen</th><th>Stand</th><th><span className="sr-only">Löschen</span></th></tr></thead>
          <tbody>{found.slice(0, 200).map(entry => <tr key={entry.id}><td>{entry.email}</td><td>{entry.postal_code}</td><td>{entry.wish ?? "—"}</td><td>{entry.source}</td><td>{formatDate(entry.created_at)}</td><td>{entry.confirmed_at ? <Badge tone="good">Bestätigt</Badge> : <Badge>Offen</Badge>}</td><td><button type="button" className="ui-btn ui-btn-danger ui-btn-icon" aria-label={`${entry.email} löschen`} title="Löschen" disabled={busy} onClick={() => void remove(entry)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></ScrollArea>
          : <EmptyState title="Keine Treffer">Versuche einen anderen Suchbegriff.</EmptyState>}
        {found.length > 200 && <p className="ui-muted">Hier stehen die neuesten 200. Die Suche findet auch ältere.</p>}
      </> : <>{entryNote && <p role="status" className="ui-note">{entryNote.text}</p>}<EmptyState title="Noch keine Einträge">Gib den Link gymora.ch/warteliste weiter.</EmptyState></>}
    </Card>
  </div>;
}
