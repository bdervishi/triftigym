"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, Camera, Database, Lightbulb } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { DataView } from "@/components/portal/data-view";
import type { Row, SectionConfig } from "@/components/portal/sections";
import { BarChart, Card, EmptyState, KpiGrid, PageHeader, Progress, RankList, Segmented, Skeleton } from "@/components/portal/ui";
import { formatDate, formatDuration, formatNumber } from "@/lib/portal/format";
import {
  MIN_OBSERVED_MINUTES, WEEKDAYS, categoryLoad, demoUsageReport, formatShare, heatmapHours, peakAndQuiet, share, slotLabel, totals, usageInsights, BOTTLENECK_LOAD,
  type UsageReport,
} from "@/lib/portal/usage";

type Period = "1" | "7" | "30";
const PERIOD_KEY = "gymora.usage.days";
const periods: { value: Period; label: string }[] = [{ value: "1", label: "Heute" }, { value: "7", label: "7 Tage" }, { value: "30", label: "30 Tage" }];

/** "45 Min.", "3 Std. 20 Min.", from 10 hours on only "138 Std." */
function formatHours(minutes: number) {
  return minutes >= 600 ? `${formatNumber(Math.round(minutes / 60))} Std.` : formatDuration(minutes);
}

function useUsageReport(days: number, gym: string, device: string | null, presenting: boolean, reload = 0) {
  const [report, setReport] = useState<UsageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (presenting) { setReport(demoUsageReport(days, new Date(), device ?? undefined)); setError(null); return; }
    const controller = new AbortController();
    const query = new URLSearchParams({ days: String(days) });
    if (gym !== "all") query.set("gym", gym);
    if (device) query.set("device", device);
    fetch(`/api/live-floor/usage?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error || "usage_unavailable"); setReport(body); setError(null); })
      .catch(failure => { if (failure.name !== "AbortError") setError(failure.message); });
    return () => controller.abort();
  }, [days, gym, device, presenting, reload]);
  return { report, error };
}

/** Weekday × hour grid, coloured by the occupied share of the observed time. */
export function UsageHeatmap({ heatmap }: { heatmap: UsageReport["heatmap"] }) {
  const hours = heatmapHours(heatmap);
  const cells = new Map(heatmap.map(cell => [`${cell.dow}-${cell.hour}`, cell]));
  return <div className="ui-heatmap-wrap" role="region" aria-label="Auslastung nach Wochentag und Stunde" tabIndex={0}>
    <div className="ui-heatmap" style={{ gridTemplateColumns: `34px repeat(${hours.length}, minmax(18px, 1fr))` }} role="img"
      aria-label={heatmap.filter(cell => share(cell, MIN_OBSERVED_MINUTES) != null).map(cell => `${slotLabel(cell.dow, cell.hour)}: ${formatShare(share(cell, MIN_OBSERVED_MINUTES))} belegt`).join(", ") || "Noch keine Messwerte"}>
      <span />
      {hours.map(hour => <span key={`h${hour}`} className="ui-heatmap-hour">{hour % 3 === 0 ? hour : ""}</span>)}
      {WEEKDAYS.map((day, index) => <div key={day} className="ui-heatmap-row" style={{ display: "contents" }}>
        <span className="ui-heatmap-day">{day}</span>
        {hours.map(hour => {
          const cell = cells.get(`${index + 1}-${hour}`);
          const load = cell ? share(cell, MIN_OBSERVED_MINUTES) : null;
          return <span key={hour} className={`ui-heatmap-cell ${load == null ? "is-empty" : ""}`}
            style={load == null ? undefined : { ["--load" as string]: load.toFixed(2) }}
            title={load == null ? `${slotLabel(index + 1, hour)}: keine Messwerte` : `${slotLabel(index + 1, hour)}: ${formatShare(load)} belegt`} />;
        })}
      </div>)}
    </div>
    <div className="ui-heatmap-legend"><span>frei</span><i /><span>voll</span><em>Grau: keine Kameradaten</em></div>
  </div>;
}

function dailyChart(report: UsageReport) {
  if (report.days === 1) {
    const today = new Date().getDay() || 7;
    return report.heatmap.filter(cell => cell.dow === today).sort((a, b) => a.hour - b.hour)
      .map(cell => ({ label: `${cell.hour}`, value: Math.round((share(cell) ?? 0) * 100), title: `${cell.hour}–${cell.hour + 1} Uhr` }));
  }
  return report.daily.map(day => ({ label: formatDate(day.day).slice(0, 5), value: Math.round((share(day) ?? 0) * 100), title: formatDate(day.day) }));
}

function DeviceDetail({ deviceId, days, presenting }: { deviceId: string; days: number; presenting: boolean }) {
  const { report, error } = useUsageReport(Math.max(days, 7), "all", deviceId, presenting);
  if (error) return <p className="ui-muted">Verlauf konnte nicht geladen werden.</p>;
  if (!report) return <Skeleton rows={2} />;
  const chart = report.daily.map(day => ({ label: formatDate(day.day).slice(0, 5), value: Math.round((share(day) ?? 0) * 100), title: formatDate(day.day) }));
  return <>
    <div className="ui-drawer-section"><h3>Auslastung pro Tag</h3><BarChart data={chart} height={120} max={100} format={value => `${value} %`} labelEvery={Math.ceil(chart.length / 7)} /></div>
    <div className="ui-drawer-section"><h3>Wann dieses Gerät gefragt ist</h3><UsageHeatmap heatmap={report.heatmap} /></div>
  </>;
}

function peakText(row: Row) {
  const load = row.peak_load as number | null | undefined;
  if (load == null || !row.peak_dow || row.peak_hour == null) return "—";
  return `${WEEKDAYS[Number(row.peak_dow) - 1]} ${row.peak_hour} Uhr · ${formatShare(load)}`;
}

const deviceConfig = (multipleGyms: boolean): SectionConfig => ({
  title: "Geräte",
  description: "",
  fields: [
    { key: "name", label: "Gerät", kind: "strong" },
    { key: "category", label: "Kategorie" },
    ...(multipleGyms ? [{ key: "gym_name", label: "Studio" }] : []),
    { key: "load", label: "Auslastung", kind: "custom", text: row => formatShare(row.load as number | null),
      render: row => row.load == null ? <span className="ui-muted">zu wenig Daten</span> : <span className="ui-load"><Progress value={Number(row.load)} max={1} label="Auslastung" /><b>{formatShare(row.load as number)}</b></span> },
    { key: "occupied_minutes", label: "Belegt", kind: "duration", align: "right" },
    { key: "sessions", label: "Nutzungen", kind: "number", align: "right" },
    { key: "avg_minutes", label: "Ø Nutzung", kind: "duration", align: "right" },
    { key: "longest_minutes", label: "Längste", kind: "duration", align: "right", table: false },
    { key: "peak", label: "Spitze", kind: "custom", text: row => peakText(row), render: row => {
      const load = row.peak_load as number | null | undefined;
      return load == null ? <span className="ui-muted">—</span> : <span className={load >= BOTTLENECK_LOAD ? "ui-peak is-full" : "ui-peak"}>{peakText(row)}</span>;
    } },
    { key: "max_minutes", label: "Höchstdauer", kind: "custom", table: false, text: row => row.max_minutes ? `${row.max_minutes} Min.` : "ohne" },
    { key: "observed_minutes", label: "Kamera aktiv", kind: "duration", table: false },
    { key: "camera_name", label: "Kamera", table: false },
    { key: "status", label: "Jetzt", kind: "status", vocab: "device" },
  ],
  status: { path: "status", vocab: "device" },
  card: {
    title: row => String(row.name),
    subtitle: row => [row.category, multipleGyms ? row.gym_name : null].filter(Boolean).join(" · "),
    figure: row => formatShare(row.load as number | null),
    meta: ["occupied_minutes", "sessions", "avg_minutes", "status"],
  },
  views: ["table", "cards", "board"],
  sorts: [
    { label: "Höchste Auslastung", key: "load_sort", dir: "desc" },
    { label: "Niedrigste Auslastung", key: "load_sort", dir: "asc" },
    { label: "Meiste Nutzungen", key: "sessions", dir: "desc" },
    { label: "Name A–Z", key: "name", dir: "asc" },
  ],
  empty: "Keine Geräte für diese Auswahl.",
});

export function DeviceUsageBoard({ audience }: { audience: "admin" | "gym" }) {
  const presenting = usePresentation();
  const [period, setPeriod] = useState<Period>("7");
  const [gym, setGym] = useState("all");
  const [reload, setReload] = useState(0);
  const [gymOptions, setGymOptions] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { try { const saved = localStorage.getItem(PERIOD_KEY); if (saved === "1" || saved === "7" || saved === "30") setPeriod(saved); } catch { /* optional */ } }, []);
  useEffect(() => { const timer = window.setInterval(() => setReload(value => value + 1), 60_000); return () => window.clearInterval(timer); }, []);
  const days = Number(period);
  const { report, error } = useUsageReport(days, gym, null, presenting, reload);

  useEffect(() => {
    if (!report || gym !== "all") return;
    const seen = new Map<string, string>();
    for (const device of report.devices) seen.set(device.gym_id, device.gym_name);
    setGymOptions([...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "de")));
  }, [report, gym]);

  const rows: Row[] = useMemo(() => (report?.devices ?? []).map(device => {
    const load = share(device, MIN_OBSERVED_MINUTES);
    return { ...device, id: device.device_id, load, load_sort: load ?? -1, avg_minutes: device.sessions ? device.occupied_minutes / device.sessions : null };
  }), [report]);

  const choosePeriod = (value: Period) => { setPeriod(value); try { localStorage.setItem(PERIOD_KEY, value); } catch { /* optional */ } };
  const actions = <>
    {gymOptions.length > 1 && <label className="ui-select"><span className="sr-only">Studio</span>
      <select value={gym} onChange={event => setGym(event.target.value)}><option value="all">Alle Studios</option>{gymOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>}
    <Segmented label="Zeitraum" value={period} options={periods} onChange={choosePeriod} />
  </>;
  const header = <PageHeader title="Geräte-Auslastung"
    description="Wie stark eure Geräte genutzt werden, anonym aus den Kamerazonen. Gezählt wird nur Zeit, in der die Kamera das Gerät sieht." actions={actions} />;
  const zonesPage = `/${audience}/zones`;

  if (error) {
    const notInstalled = error === "usage_not_installed";
    return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title={notInstalled ? "Auslastung noch nicht eingerichtet" : "Auslastung nicht verfügbar"}
      action={<button className="ui-btn ui-btn-ghost" onClick={() => setReload(value => value + 1)}>Erneut laden</button>}>
      {notInstalled ? (audience === "admin" ? "Die Datenbank-Migration 0017_device_usage.sql ist noch nicht eingespielt. Danach werden Belegungen automatisch aufgezeichnet." : "Die Aufzeichnung wird gerade eingerichtet. Bitte später erneut versuchen.") : "Die Daten konnten nicht geladen werden."}
    </EmptyState></Card></div>;
  }
  if (!report) return <div className="ui-page">{header}<Skeleton rows={4} /></div>;
  if (!report.devices.length) {
    return <div className="ui-page">{header}<Card><EmptyState icon={<Camera size={22} />} title="Noch keine Geräte eingerichtet"
      action={<Link className="ui-btn ui-btn-primary" href={zonesPage}><Camera size={16} />Zonen & Kameras einrichten</Link>}>
      Lege eine Kamera an und markiere die Geräte im Kamerabild. Sobald der Kamera-Worker sendet, entsteht hier die Auslastung.
    </EmptyState></Card></div>;
  }

  const sum = totals(report.devices);
  const overall = share(sum, MIN_OBSERVED_MINUTES);
  const { peak, quiet } = peakAndQuiet(report.heatmap);
  const online = report.devices.filter(device => device.status !== "offline");
  const busyNow = report.devices.filter(device => device.status === "occupied").length;
  const ranked = rows.filter(row => row.load != null).sort((a, b) => Number(b.load) - Number(a.load));
  const top = ranked[0];
  const chart = dailyChart(report);
  const categories = categoryLoad(report.devices);
  const multipleGyms = new Set(report.devices.map(device => device.gym_id)).size > 1;
  const insights = usageInsights(report.devices);

  return <div className="ui-page">
    {header}
    {sum.observed_minutes < 1 && <div className="ui-note" role="note"><Activity size={16} /><span><b>Noch keine Messwerte in diesem Zeitraum.</b> Belegungen werden aufgezeichnet, sobald die Kamera sendet (ab Migration 0017). Frühere Zeiträume lassen sich nicht nachträglich erfassen.</span></div>}
    <KpiGrid items={[
      { label: "Ø Auslastung", value: formatShare(overall), tone: "accent", hint: `${formatHours(sum.observed_minutes / Math.max(1, report.devices.length))} Kamerazeit je Gerät`, trend: chart.length > 2 ? chart.map(item => item.value) : undefined },
      { label: "Belegte Zeit", value: formatHours(sum.occupied_minutes), hint: `${formatNumber(sum.sessions)} Nutzungen` },
      { label: "Spitzenzeit", value: peak ? `${WEEKDAYS[peak.dow - 1]} ${peak.hour} Uhr` : "—", hint: peak ? `${formatShare(peak.load)} belegt` : "noch zu wenig Daten" },
      { label: "Ruhigste Zeit", value: quiet ? `${WEEKDAYS[quiet.dow - 1]} ${quiet.hour} Uhr` : "—", tone: "good", hint: quiet ? `${formatShare(quiet.load)} belegt` : "noch zu wenig Daten" },
      { label: "Jetzt belegt", value: `${busyNow} / ${online.length}`, tone: "info", hint: top ? `Am gefragtesten: ${top.name}` : `${report.devices.length - online.length} ohne Kameradaten` },
    ]} />
    {insights.length > 0 && <section className="ui-insights" aria-label="Hinweise zur Ausstattung">
      {insights.map(item => <article key={item.title} className={`ui-insight tone-${item.tone}`}>
        <span className="ui-insight-icon">{item.tone === "warn" ? <AlertTriangle size={17} /> : <Lightbulb size={17} />}</span>
        <div><b>{item.title}</b><p>{item.text}</p></div>
      </article>)}
    </section>}
    <div className="ui-grid-2-1">
      <Card title="Wann es voll ist" action={<span className="ui-muted">Wochentag × Uhrzeit · {periods.find(item => item.value === period)?.label}</span>}>
        <UsageHeatmap heatmap={report.heatmap} />
      </Card>
      <Card title="Nach Kategorie">
        {categories.some(item => item.load != null)
          ? <RankList max={100} items={categories.map(item => ({ label: item.category, value: Math.round((item.load ?? 0) * 100), sub: `${item.devices} ${item.devices === 1 ? "Gerät" : "Geräte"}` }))} format={value => `${value} %`} />
          : <p className="ui-muted">Noch zu wenig Daten.</p>}
        {ranked.length > 0 && <><h3 className="ui-subhead">Gefragteste Geräte</h3>
          <RankList max={100} items={ranked.slice(0, 5).map(row => ({ label: String(row.name), value: Math.round(Number(row.load) * 100), sub: `${formatNumber(Number(row.sessions))} Nutzungen` }))} format={value => `${value} %`} /></>}
      </Card>
    </div>
    {chart.length > 0 && <Card title={report.days === 1 ? "Auslastung heute nach Uhrzeit" : "Auslastung pro Tag"} action={<span className="ui-muted">Anteil belegt</span>}>
      <BarChart data={chart} height={150} max={100} format={value => `${value} %`} labelEvery={report.days === 30 ? 5 : 1} highlightLast={report.days !== 1} />
    </Card>}
    <Card flush className="ui-data-card">
      <DataView storageKey={`${audience}.usage`} config={deviceConfig(multipleGyms)} rows={rows}
        detailExtra={row => <DeviceDetail key={String(row.id)} deviceId={String(row.id)} days={days} presenting={presenting} />} />
    </Card>
    <p className="ui-footnote">Auslastung = Anteil der Zeit, in der die Kamera das Gerät belegt gesehen hat. Zeiten ohne Kamerasignal zählen nicht. Gespeichert werden nur Zeiträume (frei, belegt), keine Bilder und keine Personen.</p>
  </div>;
}
