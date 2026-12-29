"use client";

import { errorText } from "@/lib/error-text";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Building2 } from "lucide-react";
import { dailySeries, formatDate, formatDateTime, formatDuration, formatMoney, formatNumber, formatTime, readPath, shortId } from "@/lib/portal/format";
import { statusInfo } from "@/lib/portal/status";
import { Barbell, CockpitCard, CockpitHead, DayDots, FlightPath, OneThing, Street, StudioModel } from "@/components/portal/cockpit";
import { BarChart, Card, EmptyState, RankList, Skeleton } from "@/components/portal/ui";
import { useCameraData } from "@/components/portal/use-camera-data";
import { adminAttention, busiestHour, gymAttention, hasMembership, memberAttention, memberBill, street, trainingsThisMonth } from "@/lib/portal/cockpit";
import { MembershipPlans } from "@/components/membership-plans";
import type { Row } from "@/components/portal/sections";
import { usePresentation } from "@/components/presentation-context";
import { demoSummary } from "@/lib/portal/demo-data";
import type { RewardWallet } from "@/lib/portal/wallet";

const dayMonth = (value: string) => new Date(value).toLocaleDateString("de-CH", { day: "numeric", month: "long" });
const longDate = () => new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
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

function hourHistogram(rows: Row[]) {
  const hours = Array.from({ length: 18 }, (_, index) => ({ label: String(index + 5), value: 0, title: `${index + 5}–${index + 6} Uhr` }));
  for (const row of rows) { const date = new Date(String(row.checked_in_at)); const hour = date.getHours(); if (hour >= 5 && hour < 23) hours[hour - 5].value += 1; }
  return hours;
}

/* ---------------- Admin ---------------- */
type AdminData = { gyms: Row[]; accountCount: number; memberCount: number; memberships: Row[]; checkins: Row[]; rewards: Row[]; openFraud: number; applications: Row[]; billingProblems?: Row[] };
const HOUSES = 6;

export function AdminDashboard() {
  const [reload, setReload] = useState(0);
  const presenting = usePresentation();
  const { data, at, error } = useSummary<AdminData>("admin", reload);
  const camera = useCameraData(presenting).data;
  const retry = () => setReload(value => value + 1);
  if (error && !data) return <Failure message={error} retry={retry} />;
  if (!data) return <Skeleton rows={6} />;
  const active = data.memberships.filter(row => ["active", "trialing", "past_due"].includes(String(row.status)));
  const revenue = sum(active, "membership_plans.price");
  const released = sum(data.rewards.filter(row => row.status === "available"), "amount");
  const series = dailySeries(data.checkins.map(row => row.checked_in_at), 30);
  const { unit, houses } = street(data.gyms, data.checkins);
  const open = adminAttention(data, camera);
  const [first, ...others] = open;
  const sites = [...data.applications.map(row => ({ id: String(row.id), name: String(row.gym_name), href: "/admin/applications" })),
    ...data.gyms.filter(row => ["pending", "under_review"].includes(String(row.status))).map(row => ({ id: String(row.id), name: String(row.name), href: "/admin/gyms" }))].slice(0, 2);
  const billing = data.billingProblems ?? [];
  return <div className="ck">
    <Outdated error={error} at={at} retry={retry} />
    <CockpitHead title={houses.length === 1 ? "Ein Studio im Netz" : houses.length ? `${houses.length} Studios im Netz` : "Noch kein Studio im Netz"} sub={longDate()}
      figure={formatMoney(revenue)} figureText={`im Monat aus ${formatNumber(active.length)} ${active.length === 1 ? "Abo" : "Abos"}`} />
    <Street houses={houses.slice(0, HOUSES)} sites={sites} unit={unit} more={Math.max(0, houses.length - HOUSES)} signal={first?.kind === "application"} />
    <div className="ck-row">
      <CockpitCard title="Mitglieder"><dl className="ck-facts">
        <div><dt><Link href="/admin/members">Mitglieder</Link></dt><dd>{formatNumber(data.memberCount)}</dd></div>
        <div><dt><Link href="/admin/payments">Laufende Abos</Link></dt><dd>{formatNumber(active.length)}</dd></div>
        <div><dt><Link href="/admin/rewards">Zurückverdient in 30 Tagen</Link></dt><dd>{formatMoney(released)}</dd></div>
      </dl></CockpitCard>
      <OneThing attention={first ?? null} calm={{ title: "Nichts wartet auf dich", text: camera ? "Keine Bewerbungen, Prüffälle oder Störungen offen." : "Keine Bewerbungen und keine Prüffälle offen.", label: "Studio gewinnen", href: "/admin/leads" }} more={<>
        {first?.kind === "billing" && <ul className="ck-details">{billing.map(row => <li key={String(row.subscription_id)}>{row.kind === "duplicate" ? "Zweites Abo" : "Abo ohne passendes Konto"}{row.name || row.email ? ` von ${[row.name, row.email].filter(Boolean).join(", ")}` : ""}, seit {formatDate(row.since)}. <a href={`https://dashboard.stripe.com/subscriptions/${encodeURIComponent(String(row.subscription_id))}`} target="_blank" rel="noopener noreferrer">Öffnen</a></li>)}</ul>}
        {others.length > 0 && <p className="ck-others">Danach: {others.map((item, index) => <span key={item.kind}>{index > 0 && ", "}<Link href={item.href}>{item.short}</Link></span>)}</p>}
      </>} />
      <CockpitCard dark title="Check-ins" aside={<Link href="/admin/analytics">Auswertung</Link>}>
        <p className="ck-big"><b>{formatNumber(data.checkins.length)}</b> in 30 Tagen</p>
        <FlightPath values={series.map(item => item.value)} label={`Check-ins pro Tag in den letzten 30 Tagen, heute ${series.at(-1)?.value ?? 0}`} />
      </CockpitCard>
    </div>
  </div>;
}

/* ---------------- Gym ---------------- */
type GymData = { gyms: Row[]; checkins: Row[]; payouts: Row[] };

export function GymDashboard() {
  const [reload, setReload] = useState(0);
  const presenting = usePresentation();
  const { data, at, error } = useSummary<GymData>("gym", reload);
  const camera = useCameraData(presenting).data;
  useEffect(() => { const timer = window.setInterval(() => setReload(value => value + 1), 60_000); return () => window.clearInterval(timer); }, []);
  const retry = () => setReload(value => value + 1);
  if (error && !data) return <Failure message={error} retry={retry} />;
  if (!data) return <Skeleton rows={6} />;
  if (!data.gyms.length) return <EmptyState icon={<Building2 />} title="Noch kein Gym zugeordnet">Sobald das Gymora-Team dein Gym freigibt, siehst du hier deine Besuche.</EmptyState>;
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const today = data.checkins.filter(row => Date.parse(String(row.checked_in_at)) >= todayStart.getTime());
  const live = data.checkins.filter(row => row.status === "checked_in");
  const next = data.payouts.find(row => ["pending", "available", "in_transit"].includes(String(row.status)));
  const attention = gymAttention(data.checkins, camera, formatDateTime);
  const busiest = busiestHour(data.checkins);
  const cameras = (camera?.gyms ?? []).filter(gym => gym.owner).some(gym => camera?.orders.some(order => order.gym_id === gym.id && order.status === "live"));
  return <div className="ck">
    <Outdated error={error} at={at} retry={retry} />
    <CockpitHead title={data.gyms.length > 3 ? `${data.gyms.length} Studios` : data.gyms.map(row => String(row.name)).join(", ")} sub={longDate()} figure={formatNumber(live.length)} figureText={live.length === 1 ? "trainiert gerade" : "trainieren gerade"} />
    <StudioModel people={live.length} signal={attention} withCamera={cameras} />
    <div className="ck-row">
      <CockpitCard title="Gerade da" aside={<Link href="/gym/checkins">Alle Check-ins</Link>}>
        {live.length ? <ul className="ck-list">{live.slice(0, 4).map(row => <li key={String(row.id)}><b>Mitglied {shortId(row.user_id)}</b><span>seit {formatTime(row.checked_in_at)}</span></li>)}</ul>
          : <p>Gerade trainiert niemand über Gymora.</p>}
        {live.length > 4 && <p className="ck-others">und {live.length - 4} weitere</p>}
      </CockpitCard>
      <OneThing attention={attention} calm={{ title: "Alles läuft", text: next ? `Deine nächste Auszahlung: ${formatMoney(next.amount, next.currency)}, ${statusInfo("payout", next.status).label.toLowerCase()}.` : "Nichts wartet auf dich.", label: "QR-Code anzeigen", href: "/gym/qr" }}
        more={attention && attention.href !== "/gym/qr" ? <p className="ck-others"><Link href="/gym/qr">QR-Code anzeigen</Link>{next && <>, <Link href="/gym/payouts">Auszahlung {formatMoney(next.amount, next.currency)}</Link></>}</p> : undefined} />
      <CockpitCard dark title="Heute" aside={<Link href="/gym/usage">Auslastung</Link>}>
        <p className="ck-big"><b>{formatNumber(today.length)}</b> {today.length === 1 ? "Check-in" : "Check-ins"}{busiest !== null && <span>Meist am vollsten um {busiest} Uhr</span>}</p>
        <DayDots times={today.map(row => new Date(String(row.checked_in_at)))} now={new Date()} />
      </CockpitCard>
    </div>
  </div>;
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
  const current = hasMembership(m);
  const trainings = trainingsThisMonth(data.checkins);
  const month = new Date().toLocaleDateString("de-CH", { month: "long" });
  const monthKey = new Date().toLocaleDateString("sv-SE").slice(0, 7);
  const earned = sum(data.rewards.filter(row => String(row.reward_date ?? "").slice(0, 7) === monthKey && ["available", "pending", "held"].includes(String(row.status))), "amount");
  const currency = String(readPath(m, "membership_plans.currency") ?? "CHF");
  const perVisit = Number(readPath(m, "membership_plans.reward_per_visit")) || 0;
  const running = data.checkins.find(row => row.status === "checked_in");
  const attention = memberAttention(m, running, formatTime(running?.checked_in_at));
  const bill = memberBill(m, data.wallet);
  const streak = weekStreak(data.checkins);
  const recent = data.checkins.filter(row => row.status !== "checked_in").slice(0, 3);
  return <div className="ck">
    <CockpitHead title={`${greeting}${first ? `, ${first}` : ""}`} sub={m && current ? <>{String(readPath(m, "membership_plans.name") ?? "Mitgliedschaft")}{m.cancel_at ? `, endet am ${formatDate(m.cancel_at)}` : ""}</> : "Noch kein Abo"}
      figure={bill ? formatMoney(bill.amount, bill.currency) : undefined} figureText={bill?.kind === "next" ? bill.amount < bill.price ? `deine Rechnung am ${dayMonth(bill.date)}, statt ${formatMoney(bill.price, bill.currency)}` : `deine Rechnung am ${dayMonth(bill.date)}` : "Guthaben"} />
    <Barbell trainings={trainings} running={Boolean(running)}>
      <p><b>{trainings} {trainings === 1 ? "Training" : "Trainings"}</b><span>im {month}</span></p>
      <p><b>{formatMoney(earned, currency)}</b><span>zurückverdient</span></p>
      {streak > 1 && <p><b>{streak} Wochen</b><span>in Folge</span></p>}
    </Barbell>
    <div className="ck-row">
      <CockpitCard title="Letzte Trainings" aside={<Link href="/member/activity">Alle</Link>}>
        {recent.length ? <ul className="ck-list">{recent.map(row => <li key={String(row.id)}><b>{String(readPath(row, "gyms.name") ?? "Training")}</b><span>{formatDateTime(row.checked_in_at)}{row.status === "checked_out" ? row.duration_minutes ? `, ${formatDuration(row.duration_minutes)}` : "" : `, ${statusInfo("checkin", row.status).label}`}</span></li>)}</ul>
          : <p>Nach deinem ersten Besuch steht er hier.</p>}
      </CockpitCard>
      <OneThing attention={attention} calm={current ? { title: trainings ? "Leg die nächste Scheibe auf" : "Leg die erste Scheibe auf", text: perVisit ? `Jedes Training bringt dir bis zu ${formatMoney(perVisit, currency)} zurück.` : "Scanne den QR-Code am Empfang.", label: "Training starten", href: "/member/activity" }
        : { title: "Hier fehlt noch dein Abo", text: "Danach legt jedes Training eine Scheibe auf.", label: "Abo ansehen", href: "#abo" }} />
      <Link href="/member/live-floor" className="ck-card is-dark ck-photo"><span><b>Freie Geräte</b><small>Schau vor dem Training, wo Platz ist</small></span><ArrowRight size={20} aria-hidden="true" /></Link>
    </div>
    {(!current || returning) && <div id="abo"><MembershipPlans onChanged={() => setReload(value => value + 1)} /></div>}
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
