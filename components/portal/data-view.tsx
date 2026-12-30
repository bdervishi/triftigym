"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Download, KanbanSquare, LayoutGrid, Rows3, Search } from "lucide-react";
import { downloadBlob } from "@/lib/download";
import { formatDate, formatDateTime, formatRelative, formatTime, readPath, shortId } from "@/lib/portal/format";
import { statusInfo, statusOrder } from "@/lib/portal/status";
import { Avatar, Badge, DefinitionList, Drawer, EmptyState, Segmented } from "@/components/portal/ui";
import { fieldText, type Field, type Row, type SectionConfig, type ViewKind } from "@/components/portal/sections";

const viewMeta: Record<ViewKind, { label: string; icon: ReactNode }> = {
  table: { label: "Tabelle", icon: <Rows3 size={15} /> },
  cards: { label: "Karten", icon: <LayoutGrid size={15} /> },
  board: { label: "Board", icon: <KanbanSquare size={15} /> },
  timeline: { label: "Verlauf", icon: <CalendarDays size={15} /> },
};
const PAGE = 30;

export function renderField(field: Field, row: Row): ReactNode {
  const value = readPath(row, field.path ?? field.key);
  if (field.render) return field.render(row);
  switch (field.kind) {
    case "status": return value == null || value === "" ? "—" : <Badge tone={statusInfo(field.vocab ?? "", value).tone}>{statusInfo(field.vocab ?? "", value).label}</Badge>;
    case "email": return value ? <a className="ui-link" href={`mailto:${String(value)}`} onClick={event => event.stopPropagation()}>{String(value)}</a> : "—";
    case "mono": return <code className="ui-mono">{String(value ?? "—")}</code>;
    case "id": return <code className="ui-mono">{shortId(value)}</code>;
    case "relative": return value ? <time dateTime={String(value)} title={formatDateTime(value)}>{formatRelative(value)}</time> : "—";
    case "strong": return <b className="ui-strong">{fieldText(field, row)}</b>;
    default: return fieldText(field, row);
  }
}

function sortValue(row: Row, key: string, fields: Field[]) {
  const raw = readPath(row, key);
  if (raw != null && raw !== "") return typeof raw === "number" ? raw : Number.isFinite(Number(raw)) && !/^\d{4}-/.test(String(raw)) ? Number(raw) : String(raw).toLowerCase();
  const field = fields.find(item => item.key === key);
  return field ? fieldText(field, row).toLowerCase() : "";
}

function toCsv(rows: Row[], fields: Field[]) {
  const escape = (text: string) => /[";\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  return [fields.map(field => escape(field.label)).join(";"), ...rows.map(row => fields.map(field => escape(fieldText(field, row))).join(";"))].join("\n");
}

function dayLabel(value: unknown) {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "Ohne Datum";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(date); that.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - that.getTime()) / 86_400_000);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Gestern";
  return date.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long", year: today.getFullYear() === date.getFullYear() ? undefined : "numeric" });
}

export function DataView({ storageKey, config, rows: sourceRows, limit, rowActions, detailExtra, toolbarExtra, onOpen }: {
  storageKey: string; config: SectionConfig; rows: Row[]; limit?: number;
  rowActions?: (row: Row, close: () => void) => ReactNode; detailExtra?: (row: Row) => ReactNode; toolbarExtra?: ReactNode;
  /** Opens a page of its own instead of the detail drawer. */
  onOpen?: (row: Row, item: HTMLElement) => void;
}) {
  const [view, setView] = useState<ViewKind>(config.defaultView ?? config.views[0]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sortIndex, setSortIndex] = useState(0);
  const [visible, setVisible] = useState(PAGE);
  const [selected, setSelected] = useState<Row | null>(null);
  useEffect(() => {
    try { const saved = localStorage.getItem(`gymora.view.${storageKey}`) as ViewKind | null; if (saved && config.views.includes(saved)) setView(saved); else if (window.matchMedia("(max-width: 720px)").matches && (config.defaultView ?? config.views[0]) === "table" && config.views.includes("cards")) setView("cards"); } catch { /* optional */ }
  }, [storageKey, config.views, config.defaultView]);
  useEffect(() => { setVisible(PAGE); }, [search, status, sortIndex, view]);
  function chooseView(next: ViewKind) { setView(next); try { localStorage.setItem(`gymora.view.${storageKey}`, next); } catch { /* optional */ } }

  const rows = useMemo(() => config.transform ? config.transform(sourceRows) : sourceRows, [config, sourceRows]);
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (config.status) for (const row of rows) { const key = String(readPath(row, config.status.path) ?? ""); counts.set(key, (counts.get(key) ?? 0) + 1); }
    return counts;
  }, [rows, config.status]);
  const statusKeys = useMemo(() => {
    if (!config.status) return [];
    const order = statusOrder(config.status.vocab);
    return [...statusCounts.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  }, [statusCounts, config.status]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const sort = config.sorts[sortIndex] ?? config.sorts[0];
    const list = rows.filter(row => (status === "all" || String(readPath(row, config.status?.path ?? "") ?? "") === status)
      && (!needle || config.fields.some(field => fieldText(field, row).toLowerCase().includes(needle))));
    if (sort) list.sort((a, b) => { const x = sortValue(a, sort.key, config.fields), y = sortValue(b, sort.key, config.fields); return (x > y ? 1 : x < y ? -1 : 0) * (sort.dir === "desc" ? -1 : 1); });
    return list;
  }, [rows, search, status, sortIndex, config]);
  const shown = filtered.slice(0, visible);
  const tableFields = config.fields.filter(field => field.table !== false);
  const metaFields = config.card.meta.map(key => config.fields.find(field => field.key === key)).filter(Boolean) as Field[];

  function exportCsv() {
    const blob = new Blob(["﻿" + toCsv(filtered, config.fields)], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, `gymora-${storageKey.replace(/\W+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`);
  }
  const open = (row: Row, item: HTMLElement) => onOpen ? onOpen(row, item) : setSelected(row);
  const keyOpen = (row: Row) => (event: React.KeyboardEvent<HTMLElement>) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(row, event.currentTarget); } };
  const rowStatus = (row: Row) => config.status ? statusInfo(config.status.vocab, readPath(row, config.status.path)) : null;

  const cardItem = (row: Row, compact = false) => {
    const state = rowStatus(row);
    return <div key={String(row.id)} className={`ui-item ${compact ? "is-compact" : ""}`} tabIndex={0} role="button" onClick={event => open(row, event.currentTarget)} onKeyDown={keyOpen(row)}>
      <header>
        {config.card.avatar && <Avatar name={config.card.avatar(row)} size={compact ? 28 : 36} />}
        <div className="ui-item-title"><b>{config.card.title(row)}</b>{config.card.subtitle && <small>{config.card.subtitle(row)}</small>}</div>
        {config.card.figure && <em className="ui-item-figure">{config.card.figure(row)}</em>}
      </header>
      {!compact && metaFields.length > 0 && <dl>{metaFields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{renderField(field, row)}</dd></div>)}</dl>}
      {compact && state && view !== "board" && <Badge tone={state.tone}>{state.label}</Badge>}
    </div>;
  };

  let body: ReactNode;
  if (!rows.length) body = <EmptyState title="Noch keine Einträge">{config.empty}</EmptyState>;
  else if (!filtered.length) body = <EmptyState title="Keine Treffer" action={<button className="ui-btn ui-btn-ghost" onClick={() => { setSearch(""); setStatus("all"); }}>Filter zurücksetzen</button>}>Versuche einen anderen Suchbegriff oder Status.</EmptyState>;
  else if (view === "table") body = <div className="ui-table-wrap"><table className="ui-table">
    <thead><tr>{tableFields.map(field => <th key={field.key} className={field.align === "right" ? "is-right" : ""} scope="col">{field.label}</th>)}</tr></thead>
    <tbody>{shown.map(row => <tr key={String(row.id)} tabIndex={0} onClick={event => open(row, event.currentTarget)} onKeyDown={keyOpen(row)}>
      {tableFields.map((field, index) => <td key={field.key} className={field.align === "right" ? "is-right" : ""}>{index === 0 && config.card.avatar ? <span className="ui-cell-person"><Avatar name={config.card.avatar(row)} size={28} />{renderField(field, row)}</span> : renderField(field, row)}</td>)}
    </tr>)}</tbody>
  </table></div>;
  else if (view === "cards") body = <div className="ui-card-grid">{shown.map(row => cardItem(row))}</div>;
  else if (view === "board") {
    const columns = statusKeys.length ? statusKeys : ["all"];
    body = <div className="ui-board">{columns.map(key => {
      const items = filtered.filter(row => key === "all" || String(readPath(row, config.status?.path ?? "") ?? "") === key);
      const info = config.status ? statusInfo(config.status.vocab, key) : { label: "Alle", tone: "neutral" as const };
      return <section key={key} className={`ui-board-col tone-${info.tone}`}><header><Badge tone={info.tone}>{info.label}</Badge><span>{items.length}</span></header>
        <div>{items.slice(0, 50).map(row => cardItem(row, true))}{items.length > 50 && <p className="ui-muted">+ {items.length - 50} weitere · Tabelle zeigt alle</p>}{!items.length && <p className="ui-muted">Keine Einträge</p>}</div></section>;
    })}</div>;
  } else {
    const path = config.timeline ?? "created_at";
    const groups = new Map<string, Row[]>();
    for (const row of shown) { const label = dayLabel(readPath(row, path)); groups.set(label, [...(groups.get(label) ?? []), row]); }
    body = <div className="ui-timeline">{[...groups.entries()].map(([label, items]) => <section key={label}><h2>{label}<span>{items.length}</span></h2><ol>{items.map(row => {
      const state = rowStatus(row); const when = readPath(row, path);
      // A plain date has no time to show; the day is already the heading.
      return <li key={String(row.id)}><div className="ui-timeline-row" tabIndex={0} role="button" onClick={event => open(row, event.currentTarget)} onKeyDown={keyOpen(row)}>
        <time dateTime={String(when ?? "")}>{/^\d{4}-\d{2}-\d{2}$/.test(String(when)) ? "" : formatTime(when)}</time>
        <i className={`ui-dot tone-${state?.tone ?? "neutral"}`} aria-hidden="true" />
        <div><b>{config.card.title(row)}</b>{config.card.subtitle && <small>{config.card.subtitle(row)}</small>}</div>
        {config.card.figure && <em className="ui-item-figure">{config.card.figure(row)}</em>}
        {state && <Badge tone={state.tone}>{state.label}</Badge>}
      </div></li>;
    })}</ol></section>)}</div>;
  }

  return <section className="ui-dataview">
    {rows.length > 0 ? <div className="ui-toolbar">
      <label className="ui-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Suchen</span><input type="search" placeholder="Suchen …" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {config.sorts.length > 1 && <label className="ui-select"><span className="sr-only">Sortierung</span><select value={sortIndex} onChange={event => setSortIndex(Number(event.target.value))}>{config.sorts.map((sort, index) => <option key={sort.label} value={index}>{sort.label}</option>)}</select></label>}
      <div className="ui-toolbar-spacer" />
      {toolbarExtra}
      {config.views.length > 1 && <Segmented label="Ansicht" value={view} onChange={chooseView} options={config.views.map(kind => ({ value: kind, label: viewMeta[kind].label, icon: viewMeta[kind].icon }))} />}
      <button className="ui-btn ui-btn-ghost ui-btn-icon" onClick={exportCsv} disabled={!filtered.length} aria-label="Als CSV exportieren" title="Als CSV exportieren"><Download size={16} /><span>CSV</span></button>
    </div> : toolbarExtra && <div className="ui-toolbar">{toolbarExtra}</div>}
    {config.status && statusKeys.length > 1 && <div className="ui-chips" role="group" aria-label="Nach Status filtern">
      <button className={status === "all" ? "is-active" : ""} onClick={() => setStatus("all")}>Alle <span>{rows.length}</span></button>
      {statusKeys.map(key => { const info = statusInfo(config.status!.vocab, key); return <button key={key} className={status === key ? "is-active" : ""} onClick={() => setStatus(status === key ? "all" : key)}><i className={`ui-dot tone-${info.tone}`} aria-hidden="true" />{info.label} <span>{statusCounts.get(key)}</span></button>; })}
    </div>}
    {body}
    {rows.length > 0 && <footer className="ui-dataview-foot">
      <span>{filtered.length === rows.length ? `${rows.length} Einträge` : `${filtered.length} von ${rows.length} Einträgen`}{limit && rows.length >= limit ? ` · die neuesten ${limit} geladen` : ""}</span>
      {view !== "board" && filtered.length > visible && <button className="ui-btn ui-btn-ghost" onClick={() => setVisible(value => value + PAGE * 2)}>Mehr anzeigen ({filtered.length - visible})</button>}
    </footer>}
    <Drawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? config.card.title(selected) : ""} subtitle={selected && config.card.subtitle ? config.card.subtitle(selected) : undefined}
      footer={selected && rowActions ? rowActions(selected, () => setSelected(null)) : undefined}>
      {selected && <>
        {rowStatus(selected) && <p><Badge tone={rowStatus(selected)!.tone}>{rowStatus(selected)!.label}</Badge></p>}
        <DefinitionList items={config.fields.map(field => ({ label: field.label, value: renderField(field, selected) }))} />
        {detailExtra?.(selected)}
      </>}
    </Drawer>
  </section>;
}
