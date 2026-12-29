"use client";
/* eslint-disable @next/next/no-img-element -- pre-rendered cut-outs that are stacked to the pixel */

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import boxes from "@/lib/portal/hero-boxes.json";
import { MAX_PLATES, type Attention, type CameraState, type House } from "@/lib/portal/cockpit";

type Box = number[];
const place = ([left, top, width, height]: Box, extra?: CSSProperties) => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, ...extra }) as CSSProperties;

/** Title on the left, the one figure that counts on the right. */
export function CockpitHead({ title, sub, figure, figureText }: { title: ReactNode; sub?: ReactNode; figure?: ReactNode; figureText?: ReactNode }) {
  return <header className="ck-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{figure != null && <div className="ck-figure"><strong>{figure}</strong>{figureText && <span>{figureText}</span>}</div>}</header>;
}

/** The only place with a coloured button: the one thing that needs somebody. */
export function OneThing({ attention, calm, more }: { attention: Attention | null; calm: { title: string; text?: string; label?: string; href?: string }; more?: ReactNode }) {
  const item = attention ?? calm;
  const inside = <>{item.label}<ArrowRight size={18} aria-hidden="true" /></>;
  const className = `ck-button ${attention ? "is-signal" : ""}`;
  return <section className="ck-card ck-now" aria-live="polite">
    <h2>{item.title}</h2>{item.text && <p>{item.text}</p>}
    {item.href && (attention?.external ? <a className={className} href={item.href} target="_blank" rel="noopener noreferrer">{inside}</a> : item.href.startsWith("#") ? <a className={className} href={item.href}>{inside}</a> : <Link className={className} href={item.href}>{inside}</Link>)}
    {more}
  </section>;
}

export function CockpitCard({ title, aside, dark = false, children, className = "" }: { title: string; aside?: ReactNode; dark?: boolean; children: ReactNode; className?: string }) {
  return <section className={`ck-card ${dark ? "is-dark" : ""} ${className}`}><header><h2>{title}</h2>{aside}</header>{children}</section>;
}

/** One plate per training this month. A running training is the coloured plate. */
export function Barbell({ trainings, running, children }: { trainings: number; running: boolean; children?: ReactNode }) {
  const count = Math.min(MAX_PLATES, trainings);
  const plates = Array.from({ length: Math.min(MAX_PLATES, count + (running ? 1 : 0)) }, (_, index) => ({ index, name: `${running && index >= count ? "s" : "p"}${index}` }));
  if (running && count === MAX_PLATES) plates[MAX_PLATES - 1].name = `s${MAX_PLATES - 1}`;
  const map = boxes.hantel as Record<string, Box>;
  // The camera stands to the right, so plates further left are drawn first.
  const sorted = plates.filter(plate => map[plate.name]).sort((a, b) => map[a.name][0] - map[b.name][0]);
  return <div className="ck-hero ck-barbell"><div className="ck-turn"><div className="ck-bar" role="img" aria-label={`Hantel mit ${trainings} ${trainings === 1 ? "Scheibe" : "Scheiben"}, eine pro Training diesen Monat${running ? ", eine weitere für das laufende Training" : ""}`}>
    <img src="/helden/hantel/stange.webp" alt="" width={1800} height={440} />
    {sorted.map(({ index, name }) => <img key={name} src={`/helden/hantel/${name}.webp`} alt="" className={index % 2 ? "from-left" : "from-right"} style={place(map[name], { animationDelay: `${index * 45}ms` })} />)}
  </div></div>{children && <div className="ck-labels">{children}</div>}</div>;
}

const FIGURES = 16;
/** The studio as a model with one figure per person training right now. */
export function StudioModel({ people, signal, withCamera }: { people: number; signal: { object: "kamera" | "tablet"; tag: string } | null; withCamera: boolean }) {
  const shown = Math.min(FIGURES, people);
  return <div className="ck-hero ck-studio" role="img" aria-label={people ? `Modell eines Studios mit ${people} ${people === 1 ? "Person" : "Personen"} im Training` : "Modell eines Studios, gerade trainiert niemand"}>
    {(["studio", "hoch"] as const).map(view => { const map = boxes[view] as Record<string, Box>;
      const pieces = [...Array.from({ length: shown }, (_, index) => `f${index}`), ...(signal?.object === "tablet" ? ["tablet"] : []), ...(signal?.object === "kamera" ? ["kamera-aus"] : withCamera ? ["kamera"] : [])]
        .filter(name => map[name]).sort((a, b) => map[a][1] + map[a][3] - map[b][1] - map[b][3]);
      return <div key={view} className={`ck-model is-${view}`}><img src={`/helden/${view}/raum.webp`} alt="" loading="lazy" width={view === "studio" ? 1900 : 1000} height={view === "studio" ? 1220 : 1190} />
        {pieces.map(name => <img key={name} src={`/helden/${view}/${name}.webp`} alt="" loading="lazy" style={place(map[name])} />)}
        {signal && (([left, top, width]) => <span className={`ck-tag${view === "studio" && signal.object === "kamera" ? " is-side" : ""}`} style={{ left: `${left + width / 2}%`, top: `${top}%` }}>{signal.tag}</span>)(map[signal.object === "kamera" ? "kamera-aus" : "tablet"])}</div>; })}
    {people > FIGURES && <span className="ck-overflow">und {people - FIGURES} weitere</span>}
  </div>;
}

const STOREY = 11.11; // height of one storey in percent of the picture, printed by helden.py
function Building({ storeys }: { storeys: number }) {
  return <span className="ck-building" style={{ "--storeys": storeys } as CSSProperties} aria-hidden="true">
    <img src="/helden/haus/grund.webp" alt="" /><img src="/helden/haus/erdgeschoss.webp" alt="" />
    {Array.from({ length: storeys - 1 }, (_, index) => <img key={index} src="/helden/haus/stock.webp" alt="" style={{ bottom: `calc(var(--house) * ${(index + 1) * STOREY / 100})`, animationDelay: `${index * 60}ms` }} />)}
    <img src="/helden/haus/dach.webp" alt="" style={{ bottom: `calc(var(--house) * ${storeys * STOREY / 100})`, animationDelay: `${storeys * 60}ms` }} />
  </span>;
}
const SITE = <span className="ck-building" aria-hidden="true"><img src="/helden/haus/grund.webp" alt="" /><img src="/helden/haus/baustelle.webp" alt="" /></span>;

/** Every studio is a house that grows with its visits; applications are building sites. */
export function Street({ houses, sites, unit, more, signal }: { houses: House[]; sites: { id: string; name: string; href: string }[]; unit: number; more: number; signal: boolean }) {
  return <div className="ck-hero ck-street" style={{ "--n": houses.length + sites.length + 1 } as CSSProperties}><ul>
    {houses.map(house => <li key={house.id}><Building storeys={house.storeys} /><b>{house.name}</b><small>{house.visits} {house.visits === 1 ? "Besuch" : "Besuche"}</small></li>)}
    {sites.map((site, index) => <li key={site.id} className={signal && index === 0 ? "is-signal" : "is-quiet"}><Link href={site.href}>{SITE}<b>{site.name}</b><small>{signal && index === 0 ? "möchte mitmachen" : "in Prüfung"}</small></Link></li>)}
    <li className="is-plot"><Link href="/admin/leads"><span className="ck-building" aria-hidden="true"><img src="/helden/haus/grund.webp" alt="" /></span><b>Freier Platz</b><small>Studio gewinnen</small></Link></li>
  </ul>{houses.some(house => house.visits > 0) && <p className="ck-note">Ein Stockwerk steht für {unit === 1 ? "einen Besuch" : `bis zu ${unit} Besuche`} in den letzten 30 Tagen.{more > 0 && <> <Link href="/admin/gyms">{more} weitere {more === 1 ? "Studio" : "Studios"}</Link></>}</p>}</div>;
}

const STATE_TEXT: Record<CameraState, string> = { planned: "noch nicht montiert", open: "noch zu prüfen", done: "geprüft" };
/** The cameras of one order under the ceiling. */
export function CameraRow({ cameras }: { cameras: { name: string; state: CameraState }[] }) {
  return <div className="ck-hero ck-cameras"><ul className={cameras.length > 4 ? "is-many" : ""}>{cameras.map((camera, index) => <li key={index} className={`is-${camera.state}`}><img src={`/helden/kamera/${camera.state === "open" ? "kamera-offen" : "kamera"}.webp`} alt="" width={560} height={700} /><b>{camera.name}</b><small>{STATE_TEXT[camera.state]}</small></li>)}</ul></div>;
}

/** One dot per visit along today's opening day. */
export function DayDots({ times, now }: { times: Date[]; now: Date }) {
  const FROM = 5, TO = 23, SLOTS = 36; // half hours
  const slot = (date: Date) => Math.min(SLOTS - 1, Math.max(0, Math.floor((date.getHours() + date.getMinutes() / 60 - FROM) * 2)));
  const columns = new Array<number>(SLOTS).fill(0);
  for (const time of times) columns[slot(time)] += 1;
  const most = Math.max(6, ...columns), step = Math.min(11, 74 / most);
  const x = (index: number) => 6 + index * (348 / SLOTS) + 348 / SLOTS / 2;
  const at = 6 + Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - FROM) / (TO - FROM))) * 348;
  return <svg className="ck-dots" viewBox="0 0 360 118" role="img" aria-label={`${times.length} Check-ins heute, ein Punkt pro Check-in`}>
    <line x1={6} x2={354} y1={92} y2={92} /><line className="ck-dots-now" x1={at} x2={at} y1={8} y2={92} />
    {columns.flatMap((count, index) => Array.from({ length: count }, (_, level) => <circle key={`${index}-${level}`} cx={x(index)} cy={86 - level * step} r={Math.min(4, step * .42)} />))}
    {[6, 10, 14, 18, 22].map(hour => <text key={hour} x={6 + (hour - FROM) / (TO - FROM) * 348} y={111} textAnchor="middle">{hour}</text>)}
  </svg>;
}

/** The last days as one line that ends today. */
export function FlightPath({ values, label }: { values: number[]; label: string }) {
  const most = Math.max(1, ...values), W = 360, H = 118;
  const points = values.map((value, index) => [8 + index * ((W - 24) / Math.max(1, values.length - 1)), H - 14 - value / most * (H - 34)] as const);
  const path = points.map(([px, py], index) => { if (!index) return `M${px.toFixed(1)} ${py.toFixed(1)}`; const [bx, by] = points[index - 1], mid = (bx + px) / 2; return `C${mid.toFixed(1)} ${by.toFixed(1)} ${mid.toFixed(1)} ${py.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`; }).join("");
  const [ex, ey] = points[points.length - 1];
  return <svg className="ck-path" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}><path d={path} /><circle cx={ex} cy={ey} r={5} /></svg>;
}
