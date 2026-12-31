"use client";
import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Building2, CheckCircle2, Link2, Pencil, Plus, UserPlus } from "lucide-react";
import { ProfileForm, TrainingActions, CloseReviewCase, ReviewApplication } from "@/components/live-actions";
import { HealthExportCard } from "@/components/health-export-card";
import { StravaExportCard } from "@/components/strava-export-card";
import { AccountDeleteCard } from "@/components/account-delete-card";
import { MembershipPlans } from "@/components/membership-plans";
import { GymProfileEditor } from "@/components/gym-profile-editor";
import { GymAdminActions } from "@/components/gym-admin-actions";
import { WalletCard } from "@/components/portal/wallet-card";
import { growInto } from "@/lib/motion";
import { readPath } from "@/lib/portal/format";
import { ReviewCodeCard } from "@/components/review-code-card";
import { PayoutPaidAction, PayoutsAdmin } from "@/components/payouts-admin";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { PlanEditor } from "@/components/plan-editor";
import { StripePriceLink } from "@/components/stripe-price-link";
import { DataView } from "@/components/portal/data-view";
import { AdminDashboard, AnalyticsInsights, GymDashboard, MemberHome } from "@/components/portal/dashboards";
import { sectionConfigs, type Row } from "@/components/portal/sections";
import { Badge, Card, DefinitionList, Drawer, EmptyState, KpiGrid, PageHeader, Skeleton } from "@/components/portal/ui";
import { formatDate, formatDuration, formatMoney, formatNumber } from "@/lib/portal/format";
import { demoSection } from "@/lib/portal/demo-data";
import { usePresentation } from "@/components/presentation-context";

type Result = { title: string; rows: Row[]; note?: string; limit?: number };

function useSection(area: "member" | "gym" | "admin", section: string, reload: number, enabled: boolean) {
  const presenting = usePresentation();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  // Runs before the loader below, so a synchronously set sample result is not cleared again.
  useEffect(() => { setResult(null); }, [area, section, presenting]);
  useEffect(() => {
    if (!enabled) return;
    if (presenting) {
      // Presentation: fictional sample rows in the same shape, no request to the database.
      const sample = demoSection(area, section);
      setError(sample ? "" : "Dieser Bereich existiert nicht.");
      setResult(sample);
      return;
    }
    const controller = new AbortController();
    setError("");
    fetch(`/api/portal?area=${area}&section=${encodeURIComponent(section)}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setResult(body); })
      .catch(failure => { if (failure.name !== "AbortError") setError(errorText(failure, "Daten konnten nicht geladen werden.")); });
    return () => controller.abort();
  }, [area, section, reload, enabled, presenting]);
  return { result, error };
}

/** Admin plan management: plan cards with editing and Stripe linking in a side panel. */
function PlansAdmin({ rows, refresh, readOnly }: { rows: Row[]; refresh: () => void; readOnly: boolean }) {
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const active = rows.filter(row => row.active);
  return <>
    <KpiGrid items={[
      { label: "Aktive Tarife", value: formatNumber(active.length), tone: "good" },
      { label: "Online buchbar", value: formatNumber(active.filter(row => row.stripe_price_id).length), hint: "mit Stripe-Preis verknüpft", tone: "accent" },
      { label: "Ohne Stripe-Preis", value: formatNumber(active.filter(row => !row.stripe_price_id).length), hint: "noch nicht buchbar", tone: active.some(row => !row.stripe_price_id) ? "warn" : "neutral" },
    ]} />
    <div className="ui-plan-grid">
      {rows.map(plan => <article key={String(plan.id)} className={`ui-plan ${plan.active ? "" : "is-inactive"}`}>
        <header><div><h2>{String(plan.name)}</h2>{plan.description ? <p>{String(plan.description)}</p> : null}</div><Badge tone={plan.active ? "good" : "neutral"}>{plan.active ? "Aktiv" : "Inaktiv"}</Badge></header>
        <p className="ui-plan-price"><b>{formatMoney(plan.price, plan.currency)}</b><span>/ Monat</span></p>
        <DefinitionList items={[
          { label: "Reward pro Training", value: formatMoney(plan.reward_per_visit, plan.currency) },
          { label: "Max. Reward pro Monat", value: formatMoney(plan.max_reward, plan.currency) },
          { label: "Mindestdauer", value: formatDuration(plan.minimum_session_minutes) },
          { label: "Stripe", value: plan.stripe_price_id ? <span className="ui-inline-ok"><CheckCircle2 size={14} /> verknüpft</span> : <span className="ui-inline-warn"><Link2 size={14} /> nicht verknüpft</span> },
        ]} />
        <footer><span className="ui-muted">Geändert {formatDate(plan.updated_at)}</span>{!readOnly && <button className="ui-btn ui-btn-ghost" onClick={() => setEditing(plan)}><Pencil size={15} />Bearbeiten</button>}</footer>
      </article>)}
      {!readOnly && <button className="ui-plan ui-plan-add" onClick={() => setEditing("new")}><Plus size={22} /><b>Neuer Tarif</b><span>Preis, Reward und Mindestdauer festlegen</span></button>}
    </div>
    <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Neuer Tarif" : editing ? `Tarif „${String(editing.name)}“` : ""} subtitle={editing === "new" ? "Wird sofort für neue Buchungen verfügbar, sobald ein Stripe-Preis verknüpft ist." : "Änderungen gelten für folgende Check-ins."}>
      {editing === "new" && <PlanEditor embedded onSaved={refresh} onClose={() => setEditing(null)} />}
      {editing && editing !== "new" && <>
        <PlanEditor key={String(editing.id) + String(editing.updated_at)} embedded plan={editing} onSaved={refresh} onClose={() => setEditing(null)} />
        <div className="ui-drawer-section"><h3>Stripe-Preis</h3><StripePriceLink planId={String(editing.id)} priceId={editing.stripe_price_id ? String(editing.stripe_price_id) : null} onSaved={() => { refresh(); setEditing(null); }} /></div>
      </>}
    </Drawer>
  </>;
}

export function LiveArea({ area }: { area: "member" | "gym" | "admin" }) {
  const pathname = usePathname();
  const router = useRouter();
  const presenting = usePresentation();
  const section = pathname.split("/")[2] || "overview";
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload(value => value + 1), []);
  const [wizard, setWizard] = useState(false);
  const dashboard = section === "overview" && (area === "admin" || area === "gym" || area === "member");
  const { result, error } = useSection(area, section, reload, !dashboard);
  useEffect(() => { setWizard(false); }, [section]);
  // The first studios are fetched ahead, so that a tapped card can grow into its page at once.
  useEffect(() => { if (area === "member" && section === "gyms") result?.rows.slice(0, 8).forEach(row => router.prefetch(`/member/gyms/${row.id}`)); }, [area, section, result, router]);

  const shell = (content: React.ReactNode) => <div className={area === "member" ? "mx-page" : "ui-page"}>{content}</div>;
  if (dashboard) return shell(area === "admin" ? <AdminDashboard /> : area === "gym" ? <GymDashboard /> : <MemberHome />);

  const config = sectionConfigs[area][section];
  const onboarding = area === "admin" && (section === "gyms" || section === "members") ? section : null;
  const header = <PageHeader title={config?.title ?? result?.title ?? "Bereich"} description={config?.description ?? result?.note}
    actions={onboarding ? <button className="ui-btn ui-btn-primary" onClick={() => setWizard(true)}>{onboarding === "gyms" ? <><Building2 size={16} />Neues Gym aufnehmen</> : <><UserPlus size={16} />Mitglied einladen</>}</button> : undefined} />;
  const wizardDrawer = onboarding && <Drawer open={wizard} onClose={() => setWizard(false)} title={onboarding === "gyms" ? "Neues Gym aufnehmen" : "Mitglied einladen"} subtitle={onboarding === "gyms" ? "Gym und Hauptstandort werden gemeinsam angelegt und bleiben zunächst in Prüfung." : "Die Person erhält eine Einladung per E-Mail und richtet ihren Zugang selbst ein."}>
    {wizard && presenting && <p className="ui-note">In der Vorführung werden keine Gyms oder Einladungen angelegt. Wechsle oben auf „Live“, um echte Daten zu erfassen.</p>}
    {wizard && !presenting && <OnboardingWizard kind={onboarding === "gyms" ? "gym" : "member"} embedded onSaved={refresh} onClose={() => setWizard(false)} />}
  </Drawer>;

  const openCheckin = area === "member" && section === "activity" ? result?.rows.find(row => row.status === "checked_in") : undefined;
  const top = area === "member" && section === "activity" ? <Card className="mx-train-card">{presenting ? <p className="ui-note">Vorführung: Check-in und Checkout sind hier nur angedeutet. Es werden keine Trainings und keine Rewards gebucht.</p> : <><ReviewCodeCard /><TrainingActions openCheckinId={openCheckin ? String(openCheckin.id) : undefined} loading={!result && !error} onSaved={refresh} /></>}</Card> : area === "member" && section === "rewards" ? <WalletCard /> : null;

  let body: React.ReactNode;
  if (error) body = <div role="alert" className="ui-alert tone-alert"><p>{error}</p><button className="ui-btn ui-btn-ghost" onClick={refresh}>Erneut versuchen</button></div>;
  else if (!result) body = <Skeleton rows={7} />;
  else if (area === "admin" && section === "memberships") body = <PlansAdmin rows={result.rows} refresh={refresh} readOnly={presenting} />;
  else if (area === "gym" && section === "profile" && !presenting) body = <GymProfileEditor />;
  else if (area === "member" && section === "profile") {
    const profile = result.rows[0];
    body = profile ? <div className="ui-grid-2">
      <Card title="Konto"><DefinitionList items={[{ label: "Name", value: String(profile.full_name || "—") }, { label: "E-Mail", value: String(profile.email || "—") }, { label: "Mitglied seit", value: formatDate(profile.created_at) }]} /></Card>
      <Card title="Profil bearbeiten">{presenting ? <p className="ui-note">In der Vorführung wird das Profil nicht gespeichert.</p> : <ProfileForm profile={profile} onSaved={refresh} />}</Card>
      {!presenting && <MembershipPlans />}
      <HealthExportCard />
      <StravaExportCard />
      <AccountDeleteCard />
      <p className="ui-muted mx-legal-links"><a href="/agb">AGB</a> · <a href="/privacy">Datenschutzhinweis</a> · <a href="/impressum">Impressum</a> · <a href="/konto-loeschen">Konto löschen (Info)</a></p>
    </div> : <EmptyState title="Profil nicht gefunden">Bitte melde dich erneut an.</EmptyState>;
  } else if (!config) body = <EmptyState title="Dieser Bereich ist noch nicht verfügbar" />;
  else {
    const rows = config.transform ? config.transform(result.rows) : result.rows;
    body = <>
      {area === "admin" && section === "payouts" && !presenting && <PayoutsAdmin onSaved={refresh} />}
      {config.kpis && rows.length > 0 && <KpiGrid items={config.kpis(rows)} />}
      {config.kpis && result.limit !== undefined && result.rows.length >= result.limit && <p className="ui-muted">Die Kennzahlen zählen nur die neuesten {formatNumber(result.limit)} Einträge.</p>}
      {area === "admin" && section === "analytics" && result.rows.length > 0 && <AnalyticsInsights rows={result.rows} />}
      <Card flush className="ui-data-card"><DataView storageKey={`${area}.${section}`} config={{ ...config, transform: undefined }} rows={rows} limit={result.limit} onOpen={area === "member" && section === "gyms" ? (row, item) => growInto({ id: String(row.id), name: String(row.name ?? ""), place: [row.address, [row.postal_code, row.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") }, item, () => router.push(`/member/gyms/${row.id}`)) : undefined}
        rowActions={area === "admin" && section === "payouts" && !presenting ? (row, close) => ["pending", "paid"].includes(String(row.status)) ? <PayoutPaidAction id={String(row.id)} status={String(row.status)} amount={row.amount} currency={row.currency} paidAt={row.paid_at} onSaved={() => { close(); refresh(); }} /> : null : area === "admin" && section === "gyms" ? (row, close) => presenting ? <span className="ui-muted">In der Vorführung wird nichts geändert.</span> : <GymAdminActions id={String(row.id)} status={String(row.status)} hasOwner={Boolean(readPath(row, "profiles.email"))} onSaved={() => { close(); refresh(); }} /> : area === "admin" && (section === "applications" || section === "overview") ? (row, close) => row.status === "accepted" ? <span className="ui-muted">Bereits entschieden.</span> : presenting ? <span className="ui-muted">In der Vorführung wird nicht entschieden.</span> : <ReviewApplication id={String(row.id)} status={String(row.status)} onSaved={() => { close(); refresh(); }} /> : area === "admin" && section === "fraud" && !presenting ? (row, close) => ["open", "reviewing"].includes(String(row.status)) ? <CloseReviewCase id={String(row.id)} onSaved={() => { close(); refresh(); }} /> : null : undefined} /></Card>
    </>;
  }
  return shell(<>{header}{top}{body}{wizardDrawer}</>);
}
