"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ProfileForm, TrainingActions, ReviewApplication } from "@/components/live-actions";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { PlanEditor } from "@/components/plan-editor";
import { MembershipPlans } from "@/components/membership-plans";
import { StripePriceLink } from "@/components/stripe-price-link";

type Result = { title: string; columns: string[]; rows: Record<string, unknown>[]; note?: string };
export function LiveArea({ area }: { area: "member" | "gym" | "admin" }) {
  const pathname = usePathname();
  const section = pathname.split("/")[2] || "overview";
  const refresh = () => setReload(value => value + 1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setError(""); setSearch("");
    fetch(`/api/portal?area=${area}&section=${encodeURIComponent(pathname.split("/")[2] || "overview")}`, { signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setResult(body); })
      .catch(failure => { if (failure.name !== "AbortError") setError(failure.message || "Daten konnten nicht geladen werden."); });
    return () => controller.abort();
  }, [pathname, area, reload]);
  const rows = result?.rows.filter(row => Object.values(row).some(value => String(value ?? "").toLowerCase().includes(search.toLowerCase()))) ?? [];
  const emptyText = area === "admin" && section === "settings"
    ? "Es gibt noch keine protokollierten Vorgänge. Diese Seite zeigt das Systemprotokoll; bearbeitbare Plattform-Einstellungen sind noch nicht angeschlossen."
    : section === "payments" || section === "payouts"
    ? "Noch keine Abrechnungen vorhanden. Zahlungen und Auszahlungen benötigen die vollständige Stripe-Einrichtung."
    : section === "gyms" ? "Noch keine passenden Partner-Gyms vorhanden. Freigegebene Standorte erscheinen hier."
    : section === "memberships" ? "Noch keine Tarife angelegt. Die Tarifverwaltung muss noch angeschlossen werden."
    : "Für diesen Bereich gibt es noch keine echten Vorgänge. Die Vorführung ist separat über den Admin-Schalter verfügbar.";
  const openCheckin = area === "member" && section === "activity" ? result?.rows.find(row => row.status === "checked_in") : undefined;
  const review = area === "admin" && ["overview", "applications"].includes(section);
  return <div className={area === "member" ? "member-main" : "portal-content"}>
    <section className="portal-intro"><p className="eyebrow">GYMORA / {area === "admin" ? "VERWALTUNG" : area === "gym" ? "PARTNERPORTAL" : "MITGLIEDSCHAFT"} · LIVE</p><h2>{result?.title || "Dein Bereich"}</h2><p>{result?.note || "Echte Daten aus deinem Gymora-Konto."}</p></section>
    {area === "admin" && (section === "gyms" || section === "members") && <OnboardingWizard kind={section === "gyms" ? "gym" : "member"} onSaved={refresh} />}
    {area === "admin" && section === "memberships" && <section className="portal-card" style={{ marginBottom: 24 }}><PlanEditor onSaved={refresh} />{result?.rows.map(plan => <article key={String(plan.id) + String(plan.updated_at)} style={{ marginTop: 20 }}><h3>{String(plan.name)}</h3><PlanEditor plan={plan} onSaved={refresh} /><StripePriceLink planId={String(plan.id)} priceId={plan.stripe_price_id ? String(plan.stripe_price_id) : null} onSaved={refresh} /></article>)}</section>}
    {area === "member" && section === "overview" && <MembershipPlans onChanged={refresh} />}
    {area === "member" && section === "activity" && <TrainingActions openCheckinId={openCheckin ? String(openCheckin.id) : undefined} loading={!result && !error} onSaved={refresh} />}
    {error ? <div role="alert" className="form-message error"><p>{error}</p><button className="button button-outline" onClick={refresh}>Erneut versuchen</button></div>
      : !result ? <p role="status">Daten werden geladen …</p>
      : <>
        {area === "member" && section === "profile" && result.rows[0] && <ProfileForm profile={result.rows[0]} onSaved={refresh} />}
        <section className="portal-card">
          {result.rows.length > 0 && <div className="portal-tools"><label>Einträge suchen<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label><p>{rows.length} Einträge · maximal 100 neueste</p></div>}
          {rows.length === 0 ? <div className="portal-empty"><h3>{search ? "Keine Treffer" : "Noch keine Live-Daten"}</h3><p>{search ? "Versuche einen anderen Suchbegriff." : emptyText}</p><button className="button button-outline" onClick={refresh}>Aktualisieren</button></div>
          : <div className="portal-table-wrap"><table className="portal-table"><thead><tr>{result.columns.map(column => <th key={column}>{column.replaceAll("_", " ")}</th>)}{(review || area === "member" && section === "activity") && <th>Aktion</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id || index)}>{result.columns.map(column => <td key={column}>{row[column] == null ? "—" : typeof row[column] === "object" ? JSON.stringify(row[column]) : String(row[column])}</td>)}
          {review && <td><ReviewApplication id={String(row.id)} onSaved={refresh} /></td>}
          {area === "member" && section === "activity" && <td>{row.status === "checked_in" ? "Läuft · zum Beenden QR-Code scannen" : row.status === "cancelled" ? "Abgelaufen" : "Abgeschlossen"}</td>}
          </tr>)}</tbody></table></div>}
        </section>
      </>}
  </div>;
}
