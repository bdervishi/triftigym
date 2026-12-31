"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useGlide } from "@/lib/motion";
import { initials } from "@/lib/portal/format";
import type { Tone } from "@/lib/portal/status";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="ui-page-header">
    <div><h1>{title}</h1>{description && <p className="ui-page-desc">{description}</p>}</div>
    {actions && <div className="ui-page-actions">{actions}</div>}
  </header>;
}

export function Badge({ tone = "neutral", children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return <span className={`ui-badge tone-${tone}`}>{dot && <i aria-hidden="true" />}{children}</span>;
}

export type KpiItem = { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; trend?: number[] };

/** Nothing to act on: "0", "CHF 0.00" and an empty value stay grey even with a warning tone. */
export const needsAttention = (item: Pick<KpiItem, "tone" | "value">) => (item.tone === "warn" || item.tone === "alert") && /[1-9]/.test(String(item.value));

/** Key figures without tiles: the first one is large, the others follow as a quiet row. */
export function KpiGrid({ items }: { items: KpiItem[] }) {
  return <section className="ui-kpis" aria-label="Kennzahlen">{items.map(item => <article key={item.label} className={`ui-kpi${needsAttention(item) ? " is-attention" : ""}`}>
    <span className="ui-kpi-label">{item.label}</span>
    <b className="ui-kpi-value">{item.value}</b>
    {item.hint && <small className="ui-kpi-hint">{item.hint}</small>}
    {item.trend && item.trend.length > 1 && <Sparkline values={item.trend} />}
  </article>)}</section>;
}

export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${30 - (value / max) * 26}`).join(" ");
  return <svg className="ui-sparkline" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points={points} /></svg>;
}

/** Simple accessible bar chart; labels are shown sparsely so dense series stay readable. */
export function BarChart({ data, height = 160, format = (value: number) => String(value), labelEvery = 1, highlightLast = true, max: fixedMax }: { data: { label: string; value: number; title?: string }[]; height?: number; format?: (value: number) => string; labelEvery?: number; highlightLast?: boolean; max?: number }) {
  const max = fixedMax ?? Math.max(1, ...data.map(item => item.value));
  return <div className="ui-bars" style={{ height }} role="img" aria-label={data.map(item => `${item.title ?? item.label}: ${format(item.value)}`).join(", ")}>
    {data.map((item, index) => <div key={index} className={`ui-bar ${highlightLast && index === data.length - 1 ? "is-current" : ""}`} title={`${item.title ?? item.label}: ${format(item.value)}`}>
      <span className="ui-bar-fill" style={{ height: `${Math.max(item.value ? 4 : 0, (item.value / max) * 100)}%` }} />
      <small>{index % labelEvery === 0 || index === data.length - 1 ? item.label : ""}</small>
    </div>)}
  </div>;
}

/** Horizontal ranking bars (e.g. check-ins per gym). */
export function RankList({ items, format = (value: number) => String(value), max: fixedMax }: { items: { label: string; value: number; sub?: ReactNode }[]; format?: (value: number) => string; max?: number }) {
  const max = fixedMax ?? Math.max(1, ...items.map(item => item.value));
  if (!items.length) return <p className="ui-muted">Noch keine Daten.</p>;
  return <ol className="ui-rank">{items.map(item => <li key={item.label}><div><b>{item.label}</b>{item.sub && <small>{item.sub}</small>}</div><span className="ui-rank-track"><i style={{ width: `${(item.value / max) * 100}%` }} /></span><em>{format(item.value)}</em></li>)}</ol>;
}

export function Card({ title, action, children, className = "", flush = false }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return <section className={`ui-card ${flush ? "is-flush" : ""} ${className}`}>
    {(title || action) && <header className="ui-card-head">{title && <h2>{title}</h2>}{action}</header>}
    {children}
  </section>;
}

export function Avatar({ name, size = 32 }: { name: unknown; size?: number }) {
  const text = initials(name);
  return <span className="ui-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">{text}</span>;
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="ui-empty">{icon && <span className="ui-empty-icon">{icon}</span>}<b className="ui-empty-title">{title}</b>{children && <p>{children}</p>}{action}</div>;
}

/** Wide content that scrolls sideways on phones. Reachable by keyboard, so its hidden part can be read without a mouse. */
export function ScrollArea({ label, className = "ui-table-wrap", children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={className} role="region" aria-label={label} tabIndex={0}>{children}</div>;
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return <div className="ui-skeleton" role="status" aria-label="Daten werden geladen">{Array.from({ length: rows }, (_, index) => <span key={index} style={{ animationDelay: `${index * 80}ms` }} />)}</div>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void; label: string }) {
  const box = useGlide<HTMLDivElement>(value);
  return <div className="ui-segmented" ref={box} role="radiogroup" aria-label={label}>{options.map(option => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} className={value === option.value ? "is-active" : ""} onClick={() => onChange(option.value)} aria-label={option.label} title={option.label}>{option.icon}<span>{option.label}</span></button>)}</div>;
}

/** Side panel for details and forms. Closes with Escape or the backdrop; focus moves into the panel. */
export function Drawer({ open, title, subtitle, onClose, children, footer, wide = false }: { open: boolean; title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close.current(); };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("ui-no-scroll");
    return () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("ui-no-scroll"); previous?.focus?.(); };
  }, [open]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(<div className="ui-drawer-root">
    <button className="ui-drawer-backdrop" aria-label="Schliessen" onClick={onClose} tabIndex={-1} />
    <div ref={panel} className={`ui-drawer ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <header className="ui-drawer-head"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="ui-icon-button" onClick={onClose} aria-label="Schliessen"><X size={18} /></button></header>
      <div className="ui-drawer-body">{children}</div>
      {footer && <footer className="ui-drawer-foot">{footer}</footer>}
    </div>
  </div>, document.body);
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return <dl className="ui-dl">{items.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}

export function Progress({ value, max, label, tone = "accent" }: { value: number; max: number; /** What is being measured, for screen readers. */ label: string; tone?: Tone }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return <span className={`ui-progress tone-${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${percent}%` }} /></span>;
}
