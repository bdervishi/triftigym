"use client";
import { errorText } from "@/lib/error-text";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink, Navigation, Phone, QrCode, Rotate3d } from "lucide-react";
import { usePresentation } from "@/components/presentation-context";
import { Badge, Card, Skeleton } from "@/components/portal/ui";
import { openedStudio } from "@/lib/motion";
import { WEEKDAYS } from "@/lib/domain/gym-profile";
import { amenityLabels, deviceCategory, mapsUrl, openStatus, swissTime, type GymPage } from "@/lib/domain/gym-page";
import { demoGymPage } from "@/lib/portal/demo-data";

/** Studio page for members: photos, opening hours, equipment, contact and route. */
export function GymPageView({ id }: { id: string }) {
  const presenting = usePresentation();
  const [gym, setGym] = useState<GymPage | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(0);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const timer = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    setGym(null); setError(""); setShown(0);
    if (presenting) { const sample = demoGymPage(id); setGym(sample); if (!sample) setError("Studio nicht gefunden."); return; }
    const controller = new AbortController();
    fetch(`/api/gyms/${encodeURIComponent(id)}`, { cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setGym(body.gym); })
      .catch(failure => { if (failure.name !== "AbortError") setError(errorText(failure, "Das Studio konnte nicht geladen werden.")); });
    return () => controller.abort();
  }, [id, presenting]);

  const back = <Link href="/member/gyms" className="gp-back"><ArrowLeft size={16} />Alle Partner-Gyms</Link>;
  if (error) return <>{back}<div role="alert" className="ui-alert tone-alert"><p>{error}</p></div></>;
  const known = openedStudio(id);
  if (!gym) return <>{back}{known && <header className="gp-head"><h1>{known.name}</h1><p>{known.place}</p></header>}<Skeleton rows={7} /></>;
  const photos = gym.photos.filter(photo => photo.url);
  const photo = photos[shown] ?? photos[0];
  const status = now ? openStatus(gym.openingHours, now) : null;
  const today = now ? swissTime(now).day : -1;
  const hasHours = WEEKDAYS.some(([key]) => gym.openingHours[key]);
  const amenities = amenityLabels(gym.amenities);
  return <>
    {back}
    <header className="gp-head">
      <h1>{gym.name}</h1>
      <p>{[gym.address, [gym.postalCode, gym.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
      {status && <Badge tone={status.open ? "good" : "neutral"}>{status.text}</Badge>}
      <div className="gp-actions">
        <Link className="ui-btn ui-btn-primary" href="/member/activity"><QrCode size={16} />Hier einchecken</Link>
        {gym.tour && <a className="ui-btn ui-btn-ghost" href={gym.tour} target="_blank" rel="noreferrer"><Rotate3d size={16} />360°-Rundgang</a>}
        <a className="ui-btn ui-btn-ghost" href={mapsUrl(gym)} target="_blank" rel="noreferrer"><Navigation size={16} />Route planen</a>
        {gym.phone && <a className="ui-btn ui-btn-ghost" href={`tel:${gym.phone.replace(/[^+0-9]/g, "")}`}><Phone size={16} />{gym.phone}</a>}
        {gym.website && <a className="ui-btn ui-btn-ghost" href={gym.website} target="_blank" rel="noreferrer"><ExternalLink size={16} />Website</a>}
      </div>
    </header>
    {photo && <div className="gp-photos">
      {/* eslint-disable-next-line @next/next/no-img-element -- signed storage link, already downscaled */}
      <img className="gp-photo" src={photo.url!} alt={`${gym.name}, Foto ${photos.indexOf(photo) + 1} von ${photos.length}`} />
      {photos.length > 1 && <div className="gp-thumbs">{photos.map((item, index) => <button key={item.id} type="button" aria-label={`Foto ${index + 1} zeigen`} aria-pressed={item === photo} onClick={() => setShown(index)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.url!} alt="" loading="lazy" />
      </button>)}</div>}
    </div>}
    <div className="ui-grid-2 gp-cards">
      <Card title="Öffnungszeiten">{hasHours
        ? <dl className="gp-hours">{WEEKDAYS.map(([key, label], index) => <div key={key} className={index === today ? "is-today" : ""}><dt>{label}</dt><dd>{gym.openingHours[key]?.replaceAll("-", "–") ?? "geschlossen"}</dd></div>)}</dl>
        : <p className="ui-muted">Das Studio hat noch keine Öffnungszeiten eingetragen.{gym.phone ? " Ruf am besten kurz an." : ""}</p>}
      </Card>
      <Card title="Ausstattung">
        {amenities.length > 0 && <ul className="gp-amenities">{amenities.map(label => <li key={label}><Check size={15} aria-hidden="true" />{label}</li>)}</ul>}
        {gym.devices.length > 0 && <p className="gp-devices">Geräte mit Live-Anzeige: {gym.devices.map(item => `${item.count} × ${deviceCategory(item.category)}`).join(", ")}. <Link href="/member/live-floor">Freie Geräte ansehen</Link></p>}
        {!amenities.length && !gym.devices.length && <p className="ui-muted">Das Studio hat noch keine Ausstattung eingetragen.</p>}
      </Card>
    </div>
    {gym.description && <Card title="Über das Studio"><p className="gp-description">{gym.description}</p></Card>}
  </>;
}
