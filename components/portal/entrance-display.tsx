"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Expand, Minimize, ShieldCheck } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { PageHeader } from "@/components/portal/ui";
import { useLiveFloor, useNow } from "@/components/portal/use-live-floor";
import { useWakeLock } from "@/components/portal/use-wake-lock";
import { deviceLight, formatSince, lightCounts } from "@/lib/live-floor/status";

const GYM_KEY = "gymora.display.gym";
const CATEGORY_ORDER = ["cardio", "kraft", "freihantel", "funktional", "dehnen"];
const categoryRank = (category: string) => { const index = CATEGORY_ORDER.indexOf(category.toLowerCase()); return index === -1 ? CATEGORY_ORDER.length : index; };

/** Screen for the TV at the entrance: which devices are free right now. Device states only, no camera images. */
export function EntranceDisplay({ audience }: { audience: "admin" | "gym" }) {
  const presenting = usePresentation();
  const { data, error, updated } = useLiveFloor({ presenting, intervalMs: presenting ? 0 : 5_000 });
  const now = useNow(5_000);
  useWakeLock(!presenting);
  const [gymId, setGymId] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  // The server renders in another time zone: the clock appears once the browser has taken over.
  const [mounted, setMounted] = useState(false);
  const screen = useRef<HTMLElement>(null);

  useEffect(() => { setMounted(true); try { setGymId(window.localStorage.getItem(GYM_KEY) ?? ""); } catch { /* storage blocked */ } }, []);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === screen.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const gyms = useMemo(() => (data?.gyms ?? []).filter(gym => data?.devices.some(device => device.gym_id === gym.id)), [data]);
  const gym = gyms.find(item => item.id === gymId) ?? gyms[0];
  const devices = useMemo(() => (data?.devices ?? []).filter(device => device.gym_id === gym?.id), [data, gym]);
  const groups = useMemo(() => {
    const map = new Map<string, typeof devices>();
    devices.forEach(device => map.set(device.category, [...(map.get(device.category) ?? []), device]));
    return [...map.entries()].sort((a, b) => categoryRank(a[0]) - categoryRank(b[0]) || a[0].localeCompare(b[0], "de"))
      .map(([category, items]) => [category, items.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }))] as const);
  }, [devices]);
  const counts = lightCounts(devices, now);

  function chooseGym(id: string) { setGymId(id); try { window.localStorage.setItem(GYM_KEY, id); } catch { /* storage blocked */ } }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await screen.current?.requestFullscreen();
    } catch { /* fullscreen blocked by the browser */ }
  }

  return <div className="ui-page">
    <PageHeader eyebrow="Live Floor" title="Eingangs-Display"
      description="Für den Bildschirm am Eingang: Seite auf dem TV öffnen und „Vollbild“ drücken. Die Anzeige aktualisiert sich alle 5 Sekunden und zeigt keine Bilder von Personen."
      actions={<>
        {gyms.length > 1 && <label className="ui-select"><span className="sr-only">Studio</span><select value={gym?.id ?? ""} onChange={event => chooseGym(event.target.value)}>{gyms.map(item => <option key={item.id} value={item.id}>{item.name}{item.city ? ` · ${item.city}` : ""}</option>)}</select></label>}
        <Link className="ui-btn ui-btn-ghost" href={`/${audience}/zones`}>Zonen bearbeiten</Link>
      </>} />
    <section ref={screen} className={`tv ${fullscreen ? "is-fullscreen" : ""}`} aria-live="polite">
      <header className="tv-head">
        <div><p>{gym ? `${gym.name}${gym.city ? ` · ${gym.city}` : ""}` : "Gymora"}</p><h2>Geräte jetzt</h2></div>
        <div className="tv-counts">
          <span className="light-green"><b>{counts.green}</b> frei</span>
          <span className="light-red"><b>{counts.red}</b> belegt</span>
          <span className="light-yellow"><b>{counts.yellow}</b> bald frei</span>
        </div>
        <div className="tv-clock">
          <b>{mounted ? new Date(now).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }) : "–:–"}</b>
          <button type="button" className="tv-fullscreen" onClick={() => void toggleFullscreen()}>{fullscreen ? <><Minimize size={16} /> Vollbild beenden</> : <><Expand size={16} /> Vollbild</>}</button>
        </div>
      </header>
      {!data ? <p className="tv-empty">{error ? "Keine Verbindung. Neuer Versuch in wenigen Sekunden …" : "Lade Gerätestatus …"}</p>
        : !devices.length ? <p className="tv-empty">Noch keine Geräte eingerichtet. Zonen unter „Zonen & Kameras“ markieren.</p>
        : <div className="tv-groups">{groups.map(([category, items]) => <section key={category} className="tv-group">
          <h3>{category}<span>{items.filter(device => deviceLight(device, now).light === "green").length} von {items.length} frei</span></h3>
          <ul>{items.map(device => {
            const light = deviceLight(device, now);
            return <li key={device.id} className={`tv-device light-${light.light}`}>
              <i className="tv-dot" aria-hidden="true" />
              <b>{device.name}</b>
              <span>{light.label}{light.minutes !== null && light.state !== "free" ? ` · ${formatSince(light.minutes)}` : ""}</span>
            </li>;
          })}</ul>
        </section>)}</div>}
      <footer className="tv-foot">
        <span><ShieldCheck size={15} /> Anonyme Auswertung · nur Zahlen, keine Bilder von Personen</span>
        <span>{error && data ? "Verbindung unterbrochen · " : ""}aktualisiert {updated ? updated.toLocaleTimeString("de-CH") : "–"}</span>
      </footer>
    </section>
  </div>;
}
