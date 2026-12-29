"use client";
/* eslint-disable @next/next/no-img-element -- signed storage links and static samples, already sized */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Crosshair, ExternalLink, ImagePlus, Link2, Trash2, X } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Skeleton } from "@/components/portal/ui";
import { TourStage, type StageHandle } from "@/components/tour/tour-stage";
import { isPanorama, MAX_TOUR_SCENES, type Tour, type TourScene } from "@/lib/domain/tour";
import { errorText } from "@/lib/error-text";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import "./tour.css";

type Studio = { id: string; name: string; canEdit: boolean };
const post = async (body: Record<string, unknown>) => {
  const response = await fetch("/api/gym/tour", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error);
  return result;
};

/** Two JPEGs of a panorama, 4096 and 1024 pixels wide. Drawing it anew also drops the place and time stored in the photo. */
async function shrink(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url;
    await image.decode().catch(() => { throw new Error(`„${file.name}“ konnte nicht gelesen werden. Bitte ein JPG-Bild wählen.`); });
    if (!isPanorama(image.naturalWidth, image.naturalHeight)) throw new Error(`„${file.name}“ ist kein vollständiges 360°-Foto. Es muss doppelt so breit wie hoch sein. Exportiere es in der Kamera-App als 360°-Foto, nicht als Ausschnitt.`);
    const jpeg = (width: number, quality: number) => new Promise<Blob>((resolve, reject) => {
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = width / 2;
      const context = canvas.getContext("2d")!; context.imageSmoothingQuality = "high"; context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Das Foto konnte nicht verkleinert werden."))), "image/jpeg", quality);
    });
    return { full: await jpeg(Math.min(4096, image.naturalWidth), 0.82), preview: await jpeg(1024, 0.72) };
  } finally { URL.revokeObjectURL(url); }
}

/** Editor for the 360° tours of the studios this account manages. */
export function TourEditor() {
  const [studios, setStudios] = useState<Studio[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    fetch("/api/gym/profile", { cache: "no-store" }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      const list = (body.gyms as Studio[]).filter(gym => gym.canEdit);
      setStudios(list); setChosen(list[0]?.id ?? "");
    }).catch(failure => setError(errorText(failure, "Die Studios konnten nicht geladen werden.")));
  }, []);
  const head = <PageHeader title="360°-Rundgang" description="Zeig dein Studio, als wäre man dort. Der Rundgang bekommt einen eigenen Link zum Teilen."
    actions={<a className="ui-btn ui-btn-ghost" href="/rundgang/beispiel" target="_blank" rel="noreferrer"><ExternalLink size={16} />Beispiel ansehen</a>} />;
  if (error) return <>{head}<div role="alert" className="ui-alert tone-alert"><p>{error}</p></div></>;
  if (!studios) return <>{head}<Skeleton rows={6} /></>;
  if (!studios.length) return <>{head}<EmptyState title="Noch kein Studio">Den Rundgang richten Inhaber ein, sobald ihr Studio bei Gymora angelegt ist.</EmptyState></>;
  return <>{head}
    {studios.length > 1 && <label className="te-studio">Studio<select value={chosen} onChange={event => { if (!dirty || window.confirm("Nicht gespeicherte Änderungen verwerfen?")) { setDirty(false); setChosen(event.target.value); } }}>{studios.map(gym => <option key={gym.id} value={gym.id}>{gym.name}</option>)}</select></label>}
    <StudioTour key={chosen} gymId={chosen} dirty={dirty} setDirty={setDirty} />
  </>;
}

function StudioTour({ gymId, dirty, setDirty }: { gymId: string; dirty: boolean; setDirty: (dirty: boolean) => void }) {
  const [tour, setTour] = useState<Tour | null>(null);
  const [current, setCurrent] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [empty, setEmpty] = useState(false);
  const stage = useRef<StageHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const response = await fetch(`/api/gym/tour?gymId=${gymId}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    setTour(body.tour); setCurrent(body.tour.scenes[0]?.id ?? "");
  }, [gymId]);
  useEffect(() => { load().catch(failure => setMessage({ ok: false, text: errorText(failure, "Der Rundgang konnte nicht geladen werden.") })); }, [load]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (!tour) return message ? <div role="alert" className="ui-alert tone-alert"><p>{message.text}</p></div> : <Skeleton rows={6} />;

  const scenes = tour.scenes, scene = scenes.find(item => item.id === current), index = scenes.findIndex(item => item.id === current);
  const change = (next: TourScene[]) => { setTour({ ...tour, scenes: next }); setDirty(true); setMessage(null); };
  const edit = (part: Partial<TourScene>) => change(scenes.map(item => (item.id === current ? { ...item, ...part } : item)));
  const others = scenes.filter(item => item.id !== current);
  const goal = others.some(item => item.id === target) ? target : (others.find(item => !scene?.links.some(link => link.to === item.id)) ?? others[0])?.id ?? "";
  const shift = (by: number) => { const next = [...scenes]; next.splice(index + by, 0, next.splice(index, 1)[0]); change(next); };
  const unnamed = scenes.find(item => item.title.trim().length < 2);

  async function add(files: File[]) {
    setMessage(null);
    let list = scenes;
    try {
      for (const [number, file] of files.slice(0, MAX_TOUR_SCENES - scenes.length).entries()) {
        setBusy(`Foto ${number + 1} von ${files.length} wird hochgeladen …`);
        const pictures = await shrink(file), slot = await post({ action: "upload_url", gymId }), bucket = createBrowserSupabaseClient().storage.from(slot.bucket);
        for (const size of ["full", "preview"] as const) if ((await bucket.uploadToSignedUrl(slot[size].path, slot[size].token, pictures[size], { contentType: "image/jpeg" })).error) throw new Error("Das Foto konnte nicht hochgeladen werden.");
        list = [...list, { id: slot.id, title: "", description: "", startYaw: 0, links: [], url: URL.createObjectURL(pictures.full), previewUrl: URL.createObjectURL(pictures.preview) }];
        change(list); setCurrent(slot.id);
      }
      setMessage({ ok: true, text: "Hochgeladen. Gib dem Bereich jetzt einen Namen und speichere." });
    } catch (failure) { setMessage({ ok: false, text: errorText(failure, "Das Foto konnte nicht hochgeladen werden.") }); }
    finally { setBusy(""); setEmpty(false); }
  }
  async function save(published: boolean) {
    if (unnamed) { setCurrent(unnamed.id); setMessage({ ok: false, text: "Bitte gib jedem Bereich einen Namen." }); return; }
    setBusy("Wird gespeichert …"); setMessage(null);
    try {
      await post({ action: "save", gymId, published, scenes: scenes.map(({ id, title, description, startYaw, links }) => ({ id, title, description, startYaw, links })) });
      setTour({ ...tour!, published }); setDirty(false);
      setMessage({ ok: true, text: published ? "Gespeichert und veröffentlicht." : "Als Entwurf gespeichert. Andere sehen den Rundgang nicht." });
    } catch (failure) { setMessage({ ok: false, text: errorText(failure, "Der Rundgang konnte nicht gespeichert werden.") }); }
    finally { setBusy(""); }
  }
  const upload = <>
    <label className="te-check"><input type="checkbox" checked={empty} onChange={event => setEmpty(event.target.checked)} />Auf den Fotos ist niemand zu erkennen, auch nicht im Spiegel.</label>
    <button type="button" className="ui-btn ui-btn-primary" disabled={Boolean(busy) || !empty || scenes.length >= MAX_TOUR_SCENES} onClick={() => input.current?.click()}><ImagePlus size={16} />360°-Fotos wählen</button>
  </>;
  return <>
    <input ref={input} type="file" accept="image/jpeg" multiple hidden onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) void add(files); }} />
    {scene ? <div className="te">
      <div>
        <div className="te-view"><TourStage scenes={scenes} current={current} onGo={setCurrent} handle={stage} label={`Vorschau: ${scene.title || "neuer Bereich"}`}><Crosshair className="te-cross" size={34} strokeWidth={1.4} aria-hidden="true" /></TourStage></div>
        <div className="te-aim">
          <button type="button" className="ui-btn ui-btn-ghost" onClick={() => { edit({ startYaw: stage.current!.view().yaw }); setMessage({ ok: true, text: "Startblick gesetzt. Denk ans Speichern." }); }}>Als Startblick setzen</button>
          {others.length > 0 && <span className="te-link"><label>Weg nach<select value={goal} onChange={event => setTarget(event.target.value)}>{others.map(item => <option key={item.id} value={item.id}>{item.title || "Ohne Namen"}</option>)}</select></label>
            <button type="button" className="ui-btn ui-btn-ghost" onClick={() => { edit({ links: [...scene.links.filter(link => link.to !== goal), { to: goal, ...stage.current!.view() }] }); setTarget(""); }}><Link2 size={16} />Hier setzen</button></span>}
        </div>
        <p className="ui-muted">Drehe das Bild, bis das Fadenkreuz auf der Stelle liegt, an der man weitergeht. Setze am Zielort auch den Weg zurück, dann stimmt die Blickrichtung beim Ankommen.</p>
      </div>
      <Card title={`Bereich ${index + 1} von ${scenes.length}`} className="te-form">
        <label>Name<input value={scene.title} maxLength={40} placeholder="Zum Beispiel: Freihanteln" onChange={event => edit({ title: event.target.value })} /></label>
        <label>Beschreibung<textarea value={scene.description} maxLength={240} rows={3} placeholder="Was gibt es hier?" onChange={event => edit({ description: event.target.value })} /></label>
        {scene.links.length > 0 && <ul className="te-ways">{scene.links.map(link => { const name = scenes.find(item => item.id === link.to)?.title || "Ohne Namen"; return <li key={link.to}><button type="button" onClick={() => stage.current?.look(link)}>Weg nach {name}</button><button type="button" className="ui-icon-button" aria-label={`Weg nach ${name} entfernen`} onClick={() => edit({ links: scene.links.filter(item => item !== link) })}><X size={16} /></button></li>; })}</ul>}
        <div className="ui-actions">
          <button type="button" className="ui-btn ui-btn-ghost" disabled={index === 0} aria-label="Nach vorn schieben" onClick={() => shift(-1)}><ArrowUp size={16} /></button>
          <button type="button" className="ui-btn ui-btn-ghost" disabled={index === scenes.length - 1} aria-label="Nach hinten schieben" onClick={() => shift(1)}><ArrowDown size={16} /></button>
          <button type="button" className="ui-btn ui-btn-danger" onClick={() => { if (!window.confirm(`Bereich „${scene.title || "Ohne Namen"}“ entfernen?`)) return; const next = others.map(item => ({ ...item, links: item.links.filter(link => link.to !== current) })); change(next); setCurrent(next[Math.min(index, next.length - 1)]?.id ?? ""); }}><Trash2 size={16} />Entfernen</button>
        </div>
      </Card>
    </div> : <Card title="So geht’s"><ol className="te-steps">
      <li>Stelle eine 360°-Kamera auf ein Stativ, etwa auf Augenhöhe, und mache in jedem Bereich ein Foto. Am besten, wenn das Studio leer und beleuchtet ist.</li>
      <li>Exportiere die Bilder in der Kamera-App als 360°-Foto (JPG, doppelt so breit wie hoch).</li>
      <li>Lade sie hier hoch, benenne die Bereiche und setze die Wege dazwischen.</li></ol></Card>}
    {scenes.length > 0 && <div className="te-strip" role="group" aria-label="Bereiche">{scenes.map(item => <button key={item.id} type="button" aria-pressed={item.id === current} onClick={() => setCurrent(item.id)}>{item.previewUrl && <img src={item.previewUrl} alt="" />}<span>{item.title || "Ohne Namen"}</span></button>)}</div>}
    <div className="te-upload">{upload}<span className="ui-muted">{scenes.length} von {MAX_TOUR_SCENES} Bereichen</span></div>
    <Card title={<>Veröffentlichen <Badge tone={tour.published ? "good" : "neutral"}>{tour.published ? "Veröffentlicht" : "Entwurf"}</Badge></>}>
      {tour.published && !tour.public && <p className="ui-muted">Öffentlich wird der Rundgang, sobald das Studio bei Gymora freigegeben ist. Bis dahin siehst nur du ihn.</p>}
      {(busy || message) && <p role={message && !message.ok ? "alert" : "status"} className={message && !message.ok ? "ui-error-text" : "te-note"}>{busy || message?.text}</p>}
      <div className="ui-actions">
        <button type="button" className="ui-btn ui-btn-primary" disabled={Boolean(busy) || !scenes.length} onClick={() => void save(true)}>{tour.published ? "Änderungen speichern" : "Speichern und veröffentlichen"}</button>
        <button type="button" className="ui-btn ui-btn-ghost" disabled={Boolean(busy)} onClick={() => void save(false)}>{tour.published ? "Zurückziehen" : "Als Entwurf speichern"}</button>
        {scenes.length > 0 && !dirty && <a className="ui-btn ui-btn-ghost" href={`/rundgang/${tour.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={16} />Rundgang öffnen</a>}
      </div>
      {dirty && !busy && <p className="ui-muted">Es gibt nicht gespeicherte Änderungen.</p>}
    </Card>
  </>;
}
