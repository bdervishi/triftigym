"use client";

import { errorText } from "@/lib/error-text";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, ArrowRight, Building2, Camera, CreditCard, Flame, QrCode, ShieldAlert, Sparkles, Timer, UserPlus, WalletCards } from "lucide-react";
import { dailySeries, formatDate, formatDateTime, formatDuration, formatMoney, formatNumber, formatRelative, formatTime, readPath, shortId } from "@/lib/portal/format";
import { auditLabel, statusInfo } from "@/lib/portal/status";
import { Badge, BarChart, Card, EmptyState, KpiGrid, PageHeader, Progress, RankList, Skeleton } from "@/components/portal/ui";
import { MembershipPlans } from "@/components/membership-plans";
import type { Row } from "@/components/portal/sections";
import { usePresentation } from "@/components/presentation-context";
import { demoSummary } from "@/lib/portal/demo-data";
import { walletBalance, type RewardWallet } from "@/lib/portal/wallet";

const weekday = (date: Date) => date.toLocaleDateString("de-CH", { weekday: "short" }).replace(".", "");
const shortDay = (date: Date) => date.toLocaleDateString("de-CH", { day: "numeric", month: "numeric" });
const sum = (rows: Row[], path: string) => rows.reduce((total, row) => total + (Number(readPath(row, path)) || 0), 0);

function useSummary<T>(area: "admin" | "gym" | "member", reload: number) {
  const presenting = usePresentation();
  // Sample data and real data are kept apart: a failed request must never leave the sample figures on screen.
  const [loaded, setLoaded] = useState<{ presenting: boolean; data: T; at: Date } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (presenting) { setError(""); setLoaded({ presenting, data: demoSummary(area) as T, at: new Date() }); return; }
    const controller = new AbortController();
    fetch(`/api/portal/summary?area=${area}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setLoaded({ presenting, data: body, at: new Date() }); setError(""); })
      .catch(failure => { if (failure.name !== "AbortError") setError(errorText(failure, "Übersicht konnte nicht geladen werden.")); });
    return () => controller.abort();
  }, [area, reload, presenting]);
  const current = loaded?.presenting === presenting ? loaded : null;
  return { data: current?.data ?? null, at: current?.at ?? null, error };
}

function Failure({ message, retry }: { message: string; retry: () => void }) {
  return <div role="alert" className="ui-alert tone-alert"><p>{message}</p><button className="ui-btn ui-btn-ghost" onClick={retry}>Erneut versuchen</button></div>;
}

/** A single failed refresh keeps the last figures and says how old they are. */
function Outdated({ error, at, retry }: { error: string; at: Date | null; retry: () => void }) {
  if (!error || !at) return null;
  return <div role="status" className="ui-alert tone-alert"><p>Aktualisieren hat nicht geklappt. Stand von {formatTime(at.toISOString())} Uhr.</p><button className="ui-btn ui-btn-ghost" onClick={retry}>Erneut versuchen</button></div>;
}

function QuickLink({ href, icon, title, text }: { href: string; icon: ReactNode; title: string; text: string }) {
  return <Link href={href} className="ui-quick"><span className="ui-quick-icon">{icon}</span><span><b>{title}</b><small>{text}</small></span><ArrowRight size={16} className="ui-quick-arrow" /></Link>;
}

function hourHistogram(rows: Row[]) {
  const hours = Array.from({ length: 18 }, (_, index) => ({ label: String(index + 5), value: 0, title: `${index + 5}–${index + 6} Uhr` }));
  for (const row of rows) { const date = new Date(String(row.checked_in_at)); const hour = date.getHours(); if (hour >= 5 && hour < 23) hours[hour - 5].value += 1; }
  return hours;
}

/* ---------------- Admin ---------------- */
type AdminData = { gyms: Row[]; accountCount: number; memberCount: number; memberships: Row[]; checkins: Row[]; rewards: Row[]; openFraud: number; applications: Row[]; audit: Row[]; billingProblems?: Row[] };

export function AdminDashboard() {
  const [reload, setReload] = useState(0);
  const { data, at, error } = useSummary<AdminData>("admin", reload);
  const today = new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
  const header = <PageHeader eyebrow={`Plattform · ${today}`} title="Übersicht" description="Wie sich Gymora gerade entwickelt: Mitglieder, Trainings, Rewards und offene Aufgaben." />;
  if (error && !data) return <>{header}<Failure message={error} retry={() => setReload(value => value + 1)} /></>;
  if (!data) return <>{header}<Skeleton rows={6} /></>;
  const series = dailySeries(data.checkins.map(row => row.checked_in_at), 30);
  const active = data.memberships.filter(row => ["active", "trialing", "past_due"].includes(String(row.status)));
  const mrr = sum(active, "membership_plans.price");
  const approved = data.gyms.filter(row => row.status === "approved").length;
  const reviewing = data.gyms.filter(row => ["pending", "under_review"].includes(String(row.status))).length;
  const released = sum(data.rewards.filter(row => row.status === "available"), "amount");
  const gymNames = new Map(data.gyms.map(row => [String(row.id), String(row.name)]));
  const perGym = new Map<string, number>();
  for (const row of data.checkins) perGym.set(String(row.gym_id), (perGym.get(String(row.gym_id)) ?? 0) + 1);
  const ranking = [...perGym.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, value]) => ({ label: gymNames.get(id) ?? "Gym", value, sub: String(data.gyms.find(row => row.id === id)?.city ?? "") }));
  return <>
    {header}
    <Outdated error={error} at={at} retry={() => setReload(value => value + 1)} />
    {Boolean(data.billingProblems?.length) && <div role="alert" className="ui-alert tone-alert"><div>
      <p><b>{data.billingProblems!.length === 1 ? "Ein Stripe-Abo wird belastet, gehört" : `${data.billingProblems!.length} Stripe-Abos werden belastet, gehören`} hier aber zu keiner Mitgliedschaft.</b> Bitte bei Stripe prüfen, kündigen und den Betrag zurückerstatten. Danach verschwindet der Hinweis von selbst.</p>
      <ul>{data.billingProblems!.map(row => <li key={String(row.subscription_id)}>{row.kind === "duplicate" ? "Zweites Abo" : "Abo ohne passendes Konto"}{row.name || row.email ? ` von ${[row.name, row.email].filter(Boolean).join(", ")}` : ""} · seit {formatDate(row.since)} · <a className="ui-link" href={`https://dashboard.stripe.com/subscriptions/${encodeURIComponent(String(row.subscription_id))}`} target="_blank" rel="noopener noreferrer">Bei Stripe öffnen</a></li>)}</ul>
    </div></div>}
    <KpiGrid items={[
      { label: "Aktive Abos", value: formatNumber(active.length), hint: `${formatMoney(mrr)} Monatsumsatz`, tone: "accent" },
      { label: "Check-ins · 30 Tage", value: formatNumber(data.checkins.length), hint: `${formatNumber(series.slice(-7).reduce((a, b) => a + b.value, 0))} in den letzten 7 Tagen`, trend: series.map(item => item.value) },
      { label: "Rewards freigegeben", value: formatMoney(released), hint: "letzte 30 Tage", tone: "good" },
      { label: "Partner-Gyms", value: formatNumber(approved), hint: reviewing ? `${reviewing} in Prüfung` : "alle geprüft" },
      { label: "Offene Prüffälle", value: formatNumber(data.openFraud), hint: data.openFraud ? "Rewards zurückgehalten" : "alles unauffällig", tone: data.openFraud ? "alert" : "good" },
    ]} />
    <div className="ui-grid-2-1">
      <Card title="Check-ins pro Tag" action={<span className="ui-muted">letzte 30 Tage</span>}>
        <BarChart data={series.map(item => ({ label: shortDay(item.date), value: item.value, title: formatDate(item.date) }))} labelEvery={5} height={190} />
      </Card>
      <Card title="Aktivste Gyms" action={<Link className="ui-link" href="/admin/analytics">Analytics</Link>}><RankList items={ranking} format={value => `${value}×`} /></Card>
    </div>
    <div className="ui-grid-3">
      <Card title="Offene Bewerbungen" action={<Link className="ui-link" href="/admin/applications">Alle ansehen</Link>} flush>
        {data.applications.length ? <ul className="ui-list">{data.applications.map(row => { const info = statusInfo("application", row.status); return <li key={String(row.id)}><span className="ui-list-icon"><Building2 size={16} /></span><div><b>{String(row.gym_name)}</b><small>{[row.contact_name, row.city].filter(Boolean).join(" · ")} · {formatRelative(row.created_at)}</small></div><Badge tone={info.tone}>{info.label}</Badge></li>; })}</ul>
          : <EmptyState title="Keine offenen Bewerbungen">Neue Anfragen erscheinen hier.</EmptyState>}
      </Card>
      <Card title="Letzte Vorgänge" action={<Link className="ui-link" href="/admin/settings">Protokoll</Link>} flush>
        {data.audit.length ? <ul className="ui-list">{data.audit.map(row => <li key={String(row.id)}><span className="ui-list-icon"><Activity size={16} /></span><div><b>{auditLabel(row.action)}</b><small>{String(readPath(row, "profiles.full_name") || "System")} · {formatRelative(row.created_at)}</small></div></li>)}</ul>
          : <EmptyState title="Noch keine Vorgänge" />}
      </Card>
      <Card title="Schnellzugriff">
        <div className="ui-quick-list">
          <QuickLink href="/admin/gyms" icon={<Building2 size={18} />} title="Gym aufnehmen" text={`${data.gyms.length} Gyms auf der Plattform`} />
          <QuickLink href="/admin/members" icon={<UserPlus size={18} />} title="Mitglied einladen" text={`${formatNumber(data.memberCount)} Mitglieder · ${formatNumber(data.accountCount)} Konten`} />
          <QuickLink href="/admin/memberships" icon={<CreditCard size={18} />} title="Tarife verwalten" text="Preise, Rewards, Stripe" />
          <QuickLink href="/admin/fraud" icon={<ShieldAlert size={18} />} title="Prüffälle" text={data.openFraud ? `${data.openFraud} offen` : "Keine offenen Fälle"} />
        </div>
      </Card>
    </div>
  </>;
}

/* ---------------- Gym ---------------- */
type GymData = { gyms: Row[]; checkins: Row[]; payouts: Row[] };

export function GymDashboard() {
  const [reload, setReload] = useState(0);
  const { data, at, error } = useSummary<GymData>("gym", reload);
  useEffect(() => { const timer = window.setInterval(() => setReload(value => value + 1), 60_000); return () => window.clearInterval(timer); }, []);
  const names = data?.gyms.map(row => String(row.name)).join(", ");
  const header = <PageHeader eyebrow={new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })} title={names ? `Heute bei ${names}` : "Übersicht"} description="Besuche, laufende Trainings und Abrechnungen deines Studios. Aktualisiert sich jede Minute."
    actions={<Link href="/gym/qr" className="ui-btn ui-btn-primary"><QrCode size={16} />QR-Code anzeigen</Link>} />;
  if (error && !data) return <>{header}<Failure message={error} retry={() => setReload(value => value + 1)} /></>;
  if (!data) return <>{header}<Skeleton rows={6} /></>;
  if (!data.gyms.length) return <>{header}<EmptyState icon={<Building2 />} title="Noch kein Gym zugeordnet">Sobald das Gymora-Team dein Gym freigibt, siehst du hier deine Besuche.</EmptyState></>;
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const today = data.checkins.filter(row => Date.parse(String(row.checked_in_at)) >= todayStart.getTime());
  const live = data.checkins.filter(row => row.status === "checked_in");
  const done = data.checkins.filter(row => row.status === "checked_out");
  const avg = done.length ? sum(done, "duration_minutes") / done.length : 0;
  const series = dailySeries(data.checkins.map(row => row.checked_in_at), 14);
  const uniqueMembers = new Set(data.checkins.map(row => row.user_id)).size;
  const next = data.payouts.find(row => ["pending", "available", "in_transit"].includes(String(row.status)));
  return <>
    {header}
    <Outdated error={error} at={at} retry={() => setReload(value => value + 1)} />
    <KpiGrid items={[
      { label: "Heute eingecheckt", value: formatNumber(today.length), hint: `${formatNumber(series.at(-2)?.value ?? 0)} gestern`, tone: "accent" },
      { label: "Gerade im Training", value: formatNumber(live.length), hint: live.length ? "jetzt im Studio" : "niemand eingecheckt", tone: live.length ? "good" : "neutral" },
      { label: "Check-ins · 14 Tage", value: formatNumber(series.reduce((a, b) => a + b.value, 0)), hint: `${formatNumber(uniqueMembers)} verschiedene Mitglieder (30 T.)`, trend: series.map(item => item.value) },
      { label: "Ø Trainingsdauer", value: avg ? formatDuration(avg) : "—", hint: `${formatNumber(done.length)} Trainings in 30 Tagen` },
      { label: "Nächste Auszahlung", value: next ? formatMoney(next.amount, next.currency) : "—", hint: next ? `${statusInfo("payout", next.status).label} · ${formatDate(next.period_end)}` : "noch keine Abrechnung", tone: next ? "info" : "neutral" },
    ]} />
    <div className="ui-grid-2-1">
      <Card title="Besuche pro Tag" action={<span className="ui-muted">letzte 14 Tage</span>}><BarChart data={series.map(item => ({ label: weekday(item.date), value: item.value, title: formatDate(item.date) }))} height={190} /></Card>
      <Card title="Jetzt im Studio" action={<Badge tone={live.length ? "accent" : "neutral"}>{live.length} aktiv</Badge>} flush>
        {live.length ? <ul className="ui-list">{live.slice(0, 7).map(row => <li key={String(row.id)}><span className="ui-list-icon is-live"><Timer size={16} /></span><div><b>Mitglied {shortId(row.user_id)}</b><small>seit {formatTime(row.checked_in_at)} · {String(readPath(row, "gym_locations.name") ?? "")}</small></div><em className="ui-item-figure">{formatRelative(row.checked_in_at).replace("vor ", "")}</em></li>)}</ul>
          : <EmptyState title="Gerade niemand eingecheckt">Laufende Trainings erscheinen hier.</EmptyState>}
      </Card>
    </div>
    <div className="ui-grid-3">
      <Card title="Stosszeiten" action={<span className="ui-muted">Check-ins nach Uhrzeit · 30 Tage</span>}><BarChart data={hourHistogram(data.checkins)} labelEvery={3} height={150} highlightLast={false} /></Card>
      <Card title="Letzte Check-ins" action={<Link className="ui-link" href="/gym/checkins">Alle</Link>} flush>
        <ul className="ui-list">{data.checkins.slice(0, 6).map(row => { const info = statusInfo("checkin", row.status); return <li key={String(row.id)}><span className="ui-list-icon"><Activity size={16} /></span><div><b>Mitglied {shortId(row.user_id)}</b><small>{formatDateTime(row.checked_in_at)}{row.duration_minutes ? ` · ${formatDuration(row.duration_minutes)}` : ""}</small></div><Badge tone={info.tone}>{info.label}</Badge></li>; })}</ul>
      </Card>
      <Card title="Schnellzugriff">
        <div className="ui-quick-list">
          <QuickLink href="/gym/qr" icon={<QrCode size={18} />} title="QR-Check-in" text="Code am Empfang anzeigen" />
          <QuickLink href="/gym/live-floor" icon={<Camera size={18} />} title="Live Floor" text="Freie und belegte Geräte" />
          <QuickLink href="/gym/usage" icon={<Activity size={18} />} title="Geräte-Auslastung" text="Spitzenzeiten und gefragte Geräte" />
          <QuickLink href="/gym/members" icon={<UserPlus size={18} />} title="Mitglieder" text={`${formatNumber(uniqueMembers)} aktiv in 30 Tagen`} />
          <QuickLink href="/gym/payouts" icon={<WalletCards size={18} />} title="Auszahlungen" text={next ? `${formatMoney(next.amount, next.currency)} geplant` : "Übersicht"} />
        </div>
      </Card>
    </div>
  </>;
}

/* ---------------- Member ---------------- */
type MemberData = { name: string; wallet?: RewardWallet | null; membership: Row | null; rewards: Row[]; checkins: Row[] };

function weekStreak(checkins: Row[]) {
  const weeks = new Set(checkins.filter(row => row.status === "checked_out" || row.status === "checked_in").map(row => { const d = new Date(String(row.checked_in_at)); const monday = new Date(d); monday.setHours(0, 0, 0, 0); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return monday.getTime(); }));
  let streak = 0; const cursor = new Date(); cursor.setHours(0, 0, 0, 0); cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  if (!weeks.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 7); // this week can still come
  while (weeks.has(cursor.getTime())) { streak++; cursor.setDate(cursor.getDate() - 7); }
  return streak;
}

export function MemberHome() {
  const [reload, setReload] = useState(0);
  const { data, error } = useSummary<MemberData>("member", reload);
  const [returning, setReturning] = useState(false);
  useEffect(() => { setReturning(new URLSearchParams(window.location.search).has("membership")); }, []);
  if (error && !data) return <Failure message={error} retry={() => setReload(value => value + 1)} />;
  if (!data) return <Skeleton rows={5} />;
  const first = data.name.split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Guten Morgen" : hour < 18 ? "Hallo" : "Guten Abend";
  const m = data.membership;
  const current = m && ["active", "trialing", "past_due", "paused"].includes(String(m.status));
  const month = new Date().toISOString().slice(0, 7);
  const monthRewards = data.rewards.filter(row => String(row.reward_date ?? "").slice(0, 7) === month && ["available", "pending", "held"].includes(String(row.status)));
  const earned = sum(monthRewards, "amount");
  const maxReward = Number(readPath(m, "membership_plans.max_reward")) || 0;
  const price = Number(readPath(m, "membership_plans.price")) || 0;
  const currency = String(readPath(m, "membership_plans.currency") ?? "CHF");
  const perVisit = Number(readPath(m, "membership_plans.reward_per_visit")) || 0;
  const visits = data.checkins.filter(row => String(row.checked_in_at ?? "").slice(0, 7) === month && row.status === "checked_out").length;
  // The ledger counts deductions from invoices; released rewards alone would show money already used.
  const balance = data.wallet ? walletBalance(data.wallet, currency) : sum(data.rewards.filter(row => row.status === "available"), "amount");
  const open = data.checkins.find(row => row.status === "checked_in");
  const streak = weekStreak(data.checkins);
  const info = m ? statusInfo("membership", m.status) : null;
  return <div className="mx-home">
    <header className="mx-hello"><p>{greeting}{first ? `, ${first}` : ""}</p><h1>{open ? "Du trainierst gerade." : current ? "Bereit fürs nächste Training?" : "Willkommen bei Gymora."}</h1></header>
    {open && <Link href="/member/activity" className="mx-live"><span className="mx-live-pulse" aria-hidden="true" /><div><b>Training läuft seit {formatTime(open.checked_in_at)}</b><small>{String(readPath(open, "gyms.name") ?? "")} · Beim Gehen QR-Code scannen, um es zu beenden</small></div><ArrowRight size={18} /></Link>}
    {current && m ? <section className="mx-hero">
      <div className="mx-hero-top"><div><span>{String(readPath(m, "membership_plans.name") ?? "Mitgliedschaft")}</span>{info && <Badge tone={info.tone}>{info.label}</Badge>}</div><small>{m.cancel_at ? `endet am ${formatDate(m.cancel_at)}` : m.current_period_end ? `verlängert am ${formatDate(m.current_period_end)}` : ""}</small></div>
      <p className="mx-hero-label">Diesen Monat zurückverdient</p>
      <strong className="mx-hero-value">{formatMoney(earned, currency)}</strong>
      <Progress value={earned} max={maxReward} />
      <div className="mx-hero-foot"><span>{visits} {visits === 1 ? "Training" : "Trainings"}</span><span>{maxReward ? `noch ${formatMoney(Math.max(0, maxReward - earned), currency)} möglich` : ""}</span></div>
      {price > 0 && <p className="mx-hero-effective">Effektiver Preis diesen Monat <b>{formatMoney(Math.max(0, price - earned), currency)}</b> statt {formatMoney(price, currency)}</p>}
    </section> : null}
    {(!current || returning) && <MembershipPlans onChanged={() => setReload(value => value + 1)} />}
    <div className="mx-actions">
      <Link href="/member/activity" className="mx-action is-primary"><QrCode size={20} /><span><b>{open ? "Training beenden" : "Training starten"}</b><small>QR-Code am Empfang scannen</small></span></Link>
      <Link href="/member/live-floor" className="mx-action"><Camera size={20} /><span><b>Freie Geräte</b><small>Live Floor ansehen</small></span></Link>
    </div>
    <section className="mx-stats">
      <div><span><Activity size={15} />Trainings</span><b>{visits}</b><small>diesen Monat</small></div>
      <div><span><Flame size={15} />Serie</span><b>{streak}</b><small>{streak === 1 ? "Woche" : "Wochen"} in Folge</small></div>
      <div><span><WalletCards size={15} />Guthaben</span><b>{formatMoney(balance, currency)}</b><small>{balance > 0 && data.wallet?.membership?.renews_at ? `Abzug am ${shortDay(new Date(data.wallet.membership.renews_at))}` : perVisit ? `+${formatMoney(perVisit, currency)} pro Training` : "freigegeben"}</small></div>
    </section>
    <div className="mx-section-head"><h2>Letzte Trainings</h2><Link href="/member/activity">Alle</Link></div>
    {data.checkins.length ? <ul className="mx-list">{data.checkins.slice(0, 4).map(row => { const state = statusInfo("checkin", row.status); return <li key={String(row.id)}><span className="mx-list-icon"><Sparkles size={16} /></span><div><b>{String(readPath(row, "gyms.name") ?? "Training")}</b><small>{formatDateTime(row.checked_in_at)}{row.duration_minutes ? ` · ${formatDuration(row.duration_minutes)}` : ""}</small></div><Badge tone={state.tone}>{state.label}</Badge></li>; })}</ul>
      : <EmptyState title="Noch keine Trainings">Scanne beim nächsten Besuch den QR-Code am Empfang.</EmptyState>}
  </div>;
}

/* ---------------- Admin analytics insights ---------------- */
export function AnalyticsInsights({ rows }: { rows: Row[] }) {
  const series = dailySeries(rows.map(row => row.checked_in_at), 30);
  const byWeekday = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(label => ({ label, value: 0 }));
  for (const row of rows) { const d = new Date(String(row.checked_in_at)); if (!Number.isNaN(d.getTime())) byWeekday[(d.getDay() + 6) % 7].value += 1; }
  const perGym = new Map<string, number>();
  for (const row of rows) { const name = String(readPath(row, "gyms.name") ?? "Gym"); perGym.set(name, (perGym.get(name) ?? 0) + 1); }
  const durations = rows.filter(row => row.status === "checked_out").map(row => Number(row.duration_minutes) || 0);
  const buckets = [["< 30 Min.", 0, 30], ["30–44", 30, 45], ["45–59", 45, 60], ["60–89", 60, 90], ["90+", 90, 10_000]].map(([label, from, to]) => ({ label: String(label), value: durations.filter(value => value >= Number(from) && value < Number(to)).length }));
  return <>
    <div className="ui-grid-2-1">
      <Card title="Check-ins pro Tag" action={<span className="ui-muted">letzte 30 Tage</span>}><BarChart data={series.map(item => ({ label: shortDay(item.date), value: item.value, title: formatDate(item.date) }))} labelEvery={5} height={190} /></Card>
      <Card title="Nach Gym"><RankList items={[...perGym.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }))} format={value => `${value}×`} /></Card>
    </div>
    <div className="ui-grid-3">
      <Card title="Wochentage"><BarChart data={byWeekday} height={150} highlightLast={false} /></Card>
      <Card title="Uhrzeiten"><BarChart data={hourHistogram(rows)} labelEvery={3} height={150} highlightLast={false} /></Card>
      <Card title="Trainingsdauer" action={<span className="ui-muted">Mindestdauer meist 45 Min.</span>}><BarChart data={buckets} height={150} highlightLast={false} /></Card>
    </div>
  </>;
}
