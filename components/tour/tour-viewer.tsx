"use client";
/* eslint-disable @next/next/no-img-element -- signed storage links and static samples, already sized */
import { OriginLink } from "@/components/origin-link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Pause, Play, Share2 } from "lucide-react";
import { TourStage } from "@/components/tour/tour-stage";
import type { Tour } from "@/lib/domain/tour";
import "./tour.css";

/** Full-screen 360° tour of a studio. */
export function TourViewer({ tour, draft, example, action }: { tour: Tour; draft: boolean; example: boolean; action: { href: string; label: string } }) {
  const [current, setCurrent] = useState(tour.scenes[0].id);
  const [playing, setPlaying] = useState(false);
  const [hint, setHint] = useState(true);
  const [copied, setCopied] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const index = Math.max(0, tour.scenes.findIndex(scene => scene.id === current));
  const scene = tour.scenes[index];
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setCurrent(tour.scenes[(index + 1) % tour.scenes.length].id), 9000);
    return () => window.clearTimeout(timer);
  }, [playing, index, tour.scenes]);
  useEffect(() => { const box = strip.current, item = box?.children[index] as HTMLElement | undefined; if (box && item) box.scrollTo({ left: item.offsetLeft - (box.clientWidth - item.clientWidth) / 2, behavior: "smooth" }); }, [index]);
  async function share() {
    const url = `${window.location.origin}/rundgang/${tour.slug}`;
    try {
      if (navigator.share) return await navigator.share({ title: `360°-Rundgang: ${tour.name}`, url });
      await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2500);
    } catch { /* Closed the share sheet. */ }
  }
  const touched = () => { setPlaying(false); setHint(false); };
  return <main className="tr">
    <TourStage scenes={tour.scenes} current={current} onGo={setCurrent} intro turning={playing} onTouch={touched} label={`360°-Ansicht: ${scene.title}, ${tour.name}`} />
    <header className="tr-top">
      <OriginLink href="/" className="tr-logo" aria-label="Gymora – Startseite"><img src="/branding/gymora-icon.svg" alt="" width={34} height={34} /></OriginLink>
      <div><h1>{tour.name}</h1><p>{example ? "Beispiel, am Computer erzeugt" : draft ? "Entwurf, nur für dich sichtbar" : tour.city}</p></div>
      {tour.scenes.length > 1 && <button type="button" className="tr-round" aria-pressed={playing} aria-label={playing ? "Automatischen Rundgang anhalten" : "Automatischen Rundgang starten"} onClick={() => { setHint(false); setPlaying(!playing); }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>}
      {!draft && <button type="button" className="tr-round" aria-label="Rundgang teilen" onClick={() => void share()}><Share2 size={18} /></button>}
      <OriginLink className="tr-action" href={action.href}>{action.label}</OriginLink>
    </header>
    <p className="tr-copied" role="status">{copied ? "Link kopiert" : ""}</p>
    <div className="tr-bottom">
      <section className="tr-info" key={scene.id} aria-live="polite"><h2>{scene.title}</h2>{scene.description && <p>{scene.description}</p>}
        {hint && <small>Ziehen zum Umschauen, Punkte antippen zum Weitergehen</small>}</section>
      {tour.scenes.length > 1 && <nav className="tr-strip" aria-label="Bereiche" ref={strip}>{tour.scenes.map(item => <button key={item.id} type="button" aria-current={item.id === current ? "true" : undefined} onClick={() => { touched(); setCurrent(item.id); }}>
        {item.previewUrl && <img src={item.previewUrl} alt="" crossOrigin="anonymous" loading="lazy" />}<span>{item.title}</span></button>)}
        <OriginLink className="tr-end" href={action.href}><span>{action.label}</span><ArrowRight size={18} aria-hidden="true" /></OriginLink></nav>}
    </div>
  </main>;
}
