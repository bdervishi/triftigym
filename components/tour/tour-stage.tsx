"use client";
/* eslint-disable @next/next/no-img-element -- signed storage links and static samples, already sized */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { arrivalYaw, project, wrap, type TourScene, type View } from "@/lib/domain/tour";
import { loadPicture, Panorama, type Camera } from "@/lib/tour/panorama";

export type StageHandle = { view: () => View; look: (view: Partial<View>) => void };
type Props = {
  scenes: TourScene[]; current: string; onGo: (id: string) => void; handle?: Ref<StageHandle>;
  /** Start from above and dive into the first area. */ intro?: boolean; /** Turn slowly without being touched. */ turning?: boolean;
  onTouch?: () => void; label: string; children?: React.ReactNode;
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const between = (a: number, b: number, t: number) => a + (b - a) * t;
const clampPitch = (pitch: number) => Math.max(-80, Math.min(80, pitch));
const SCALE = { near: 0.36, far: 1.35 };

/** The panorama itself: look around by dragging, pinching, wheel or arrow keys, and fly to another area. */
export function TourStage({ scenes, current, onGo, handle, intro = false, turning = false, onTouch, label, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const spots = useRef<HTMLDivElement>(null);
  const [flat, setFlat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  /** Phones take the graphics memory away from a tab in the background; then a new canvas starts over. */
  const [round, setRound] = useState(0);
  const live = useRef({ scenes, onGo, onTouch, turning }); live.current = { scenes, onGo, onTouch, turning };
  const control = useRef<{ show: (id: string) => void; look: (view: Partial<View>) => void; view: () => View } | null>(null);
  useImperativeHandle(handle, () => ({ view: () => control.current?.view() ?? { yaw: 0, pitch: 0 }, look: view => control.current?.look(view) }), []);

  useEffect(() => {
    const element = canvas.current!;
    let panorama: Panorama;
    try { panorama = new Panorama(element); } catch { setFlat(true); setLoading(false); return; }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const base = () => (element.clientHeight > element.clientWidth ? 0.86 : 0.66);
    const camera: Camera = { yaw: 0, pitch: 0, scale: base(), bend: 0, blur: 0 };
    let shown = "", wanted = "", flight: { from: string; to: string; start: number; time: number; a: Camera; turnBy: number; arrive: number; settle: number } | null = null;
    let move: { start: number; time: number; from: Camera; to: Camera } | null = null;
    let speed = { yaw: 0, pitch: 0 }, dirty = true, frame = 0, last = performance.now(), alive = true;
    const pointers = new Map<number, { x: number; y: number }>();
    const scene = (id: string) => live.current.scenes.find(item => item.id === id);
    const best = (id: string) => (panorama.has(`${id}:full`) ? `${id}:full` : `${id}:preview`);
    const get = async (item: TourScene, size: "full" | "preview") => {
      const key = `${item.id}:${size}`, url = size === "full" ? item.url : item.previewUrl;
      if (!url || panorama.has(key)) return;
      const picture = await loadPicture(url);
      if (alive) { panorama.put(key, picture); dirty = true; }
    };
    const sharpen = async (id: string) => {
      const item = scene(id);
      if (!item) return;
      try { await get(item, "full"); if (alive && shown === id && !flight) panorama.keep([`${id}:full`, ...live.current.scenes.map(other => `${other.id}:preview`)]); } catch { /* The preview stays. */ }
    };
    const land = (id: string) => {
      shown = id; dirty = true; setLoading(false); void sharpen(id);
      // The small pictures of the other areas, so the next flight starts at once.
      for (const other of live.current.scenes) void get(other, "preview").catch(() => undefined);
    };
    const animate = (to: Partial<Camera>, time: number) => { move = { start: performance.now(), time: calm ? 1 : time, from: { ...camera }, to: { ...camera, ...to, yaw: to.yaw === undefined ? camera.yaw : camera.yaw + wrap(to.yaw - camera.yaw) } }; dirty = true; };
    const show = async (id: string) => {
      const item = scene(id);
      if (!item || id === wanted) return;
      wanted = id; setFailed(false);
      if (!panorama.has(best(id))) {
        setLoading(true);
        try { await get(item, item.previewUrl ? "preview" : "full"); } catch { if (alive && wanted === id) { setLoading(false); setFailed(true); wanted = shown; } return; }
      }
      if (!alive || wanted !== id) return;
      speed = { yaw: 0, pitch: 0 };
      if (!shown) {
        Object.assign(camera, { yaw: item.startYaw, pitch: 0, scale: base(), bend: 0 });
        if (intro && !calm) { const end = { ...camera }; Object.assign(camera, { yaw: item.startYaw - 150, pitch: -90, scale: element.clientHeight > element.clientWidth ? 4.6 : 2.9, bend: 1 }); animate(end, 3200); }
        return land(id);
      }
      const way = scene(shown)?.links.find(link => link.to === id);
      move = null; setLoading(false);
      flight = { from: shown, to: id, start: performance.now(), time: calm ? 260 : 1250, a: { ...camera }, turnBy: way ? wrap(way.yaw - camera.yaw) : 0, arrive: way ? arrivalYaw(shown, item) : item.startYaw - 25, settle: item.startYaw };
      dirty = true;
    };
    control.current = {
      show: id => void show(id), view: () => ({ yaw: Math.round(wrap(camera.yaw) * 10) / 10, pitch: Math.round(camera.pitch * 10) / 10 }),
      look: view => animate({ ...view, scale: base(), bend: 0 }, 700),
    };
    const place = () => {
      const box = spots.current;
      if (!box) return;
      const aspect = element.clientWidth / Math.max(1, element.clientHeight), links = scene(shown)?.links ?? [];
      box.querySelectorAll<HTMLElement>("[data-to]").forEach(spot => {
        const link = links.find(item => item.to === spot.dataset.to);
        const at = link && !flight && camera.bend < 0.02 ? project(link, camera, camera.scale, aspect) : null;
        spot.style.visibility = at ? "visible" : "hidden";
        if (at) spot.style.transform = `translate(${((at.x + 1) / 2) * element.clientWidth}px, ${((1 - at.y) / 2) * element.clientHeight}px)`;
      });
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const step = Math.min(0.05, (now - last) / 1000); last = now;
      if (flight) {
        const t = Math.min(1, (now - flight.start) / flight.time), turn = ease(Math.min(1, t / 0.55)), push = ease(t), fade = Math.max(0, Math.min(1, (t - 0.42) / 0.33));
        const a: Camera = calm ? flight.a : { ...flight.a, yaw: flight.a.yaw + flight.turnBy * turn, pitch: between(flight.a.pitch, -4, turn), scale: between(flight.a.scale, 0.2, push), blur: Math.sin(Math.PI * Math.min(1, t / 0.9)) };
        const b: Camera = { yaw: calm ? flight.settle : flight.arrive, pitch: calm ? 0 : between(-4, 0, t), scale: calm ? base() : between(1.25, base(), ease(Math.max(0, (t - 0.35) / 0.65))), bend: 0, blur: calm ? 0 : Math.max(0, 1 - (t - 0.42) / 0.45) * (fade > 0 ? 1 : 0) };
        panorama.resize(); panorama.draw({ key: best(flight.from), camera: a }, { key: best(flight.to), camera: b }, calm ? t : fade);
        if (t >= 1) { const done = flight; flight = null; Object.assign(camera, b, { blur: 0 }); land(done.to); if (!calm && Math.abs(wrap(done.settle - camera.yaw)) > 2) animate({ yaw: done.settle, pitch: 0 }, 1900); }
        place();
        return;
      }
      if (!shown) return;
      if (move) {
        const t = Math.min(1, (now - move.start) / move.time), e = ease(t);
        for (const key of ["yaw", "pitch", "bend"] as const) camera[key] = between(move.from[key], move.to[key], e);
        camera.scale = Math.exp(between(Math.log(move.from.scale), Math.log(move.to.scale), e));
        if (t >= 1) move = null;
        dirty = true;
      } else if (!pointers.size) {
        if (Math.abs(speed.yaw) + Math.abs(speed.pitch) > 0.4) { camera.yaw += speed.yaw * step; camera.pitch = clampPitch(camera.pitch + speed.pitch * step); const slow = Math.exp(-step * 4.5); speed = { yaw: speed.yaw * slow, pitch: speed.pitch * slow }; dirty = true; }
        else if (live.current.turning && !calm) { camera.yaw += 9 * step; dirty = true; }
      }
      if (dirty) { dirty = false; panorama.resize(); panorama.draw({ key: best(shown), camera }); }
      place();
    };
    frame = requestAnimationFrame(tick);

    const touch = () => { if (move && camera.bend > 0) Object.assign(camera, { bend: 0, pitch: 0, scale: base() }); move = null; live.current.onTouch?.(); };
    const zoom = (factor: number) => { camera.scale = Math.max(SCALE.near, Math.min(SCALE.far, camera.scale * factor)); dirty = true; };
    let moved = 0;
    const down = (event: PointerEvent) => { if (flight) return; element.setPointerCapture(event.pointerId); pointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); speed = { yaw: 0, pitch: 0 }; touch(); };
    const drag = (event: PointerEvent) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const now = { x: event.clientX, y: event.clientY };
      if (pointers.size === 1) {
        const degrees = 2 * camera.scale / element.clientHeight * 180 / Math.PI, dx = (before.x - now.x) * degrees, dy = (now.y - before.y) * degrees;
        camera.yaw += dx; camera.pitch = clampPitch(camera.pitch + dy); dirty = true;
        const seconds = Math.max(0.008, (event.timeStamp - moved) / 1000); moved = event.timeStamp;
        speed = { yaw: between(speed.yaw, dx / seconds, 0.35), pitch: between(speed.pitch, dy / seconds, 0.35) };
      } else {
        const other = [...pointers].find(([id]) => id !== event.pointerId)![1];
        zoom(Math.hypot(before.x - other.x, before.y - other.y) / Math.max(1, Math.hypot(now.x - other.x, now.y - other.y)));
      }
      pointers.set(event.pointerId, now);
    };
    const up = (event: PointerEvent) => { if (!pointers.delete(event.pointerId)) return; if (event.timeStamp - moved > 80 || pointers.size) speed = { yaw: 0, pitch: 0 }; };
    const wheel = (event: WheelEvent) => { event.preventDefault(); if (flight) return; touch(); zoom(Math.exp(event.deltaY * 0.0012)); };
    const key = (event: KeyboardEvent) => {
      const step = ({ ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] } as Record<string, number[]>)[event.key];
      if (step) { event.preventDefault(); if (flight) return; const target = move?.to ?? camera; const next = { yaw: target.yaw + step[0], pitch: clampPitch(target.pitch + step[1]) }; touch(); animate(next, 260); }
      else if (event.key === "+" || event.key === "-") { touch(); zoom(event.key === "+" ? 0.88 : 1.14); }
    };
    const lost = (event: Event) => { event.preventDefault(); alive = false; cancelAnimationFrame(frame); if (round < 5) setRound(round + 1); else setFlat(true); };
    const size = new ResizeObserver(() => { dirty = true; }); size.observe(element);
    element.addEventListener("pointerdown", down); element.addEventListener("pointermove", drag); element.addEventListener("pointerup", up); element.addEventListener("pointercancel", up);
    element.addEventListener("wheel", wheel, { passive: false }); element.addEventListener("keydown", key); element.addEventListener("webglcontextlost", lost);
    return () => {
      alive = false; cancelAnimationFrame(frame); size.disconnect(); control.current = null; panorama.dispose();
      element.removeEventListener("pointerdown", down); element.removeEventListener("pointermove", drag); element.removeEventListener("pointerup", up); element.removeEventListener("pointercancel", up);
      element.removeEventListener("wheel", wheel); element.removeEventListener("keydown", key); element.removeEventListener("webglcontextlost", lost);
    };
  }, [intro, round]);
  useEffect(() => { control.current?.show(current); }, [current, flat, round]);

  const scene = scenes.find(item => item.id === current);
  return <div className="tr-stage">
    {flat && scene
      // Without WebGL: the flat picture, scrolled sideways.
      ? <div className="tr-flat" tabIndex={0} aria-label={label}><img src={scene.url ?? scene.previewUrl ?? ""} alt={label} /></div>
      : <canvas key={round} ref={canvas} tabIndex={0} role="img" aria-label={`${label}. Ziehen oder Pfeiltasten benutzen, um sich umzuschauen.`} />}
    {!flat && scene && <div className="tr-spots" ref={spots}>{scene.links.map(link => { const target = scenes.find(item => item.id === link.to); return target && <button key={`${scene.id}-${link.to}`} type="button" data-to={link.to} style={{ visibility: "hidden" }} onClick={() => { live.current.onTouch?.(); onGo(link.to); }}><i aria-hidden="true" /><span>{target.title}</span></button>; })}</div>}
    {loading && <p className="tr-wait" role="status"><i aria-hidden="true" />Rundgang wird geladen …</p>}
    {failed && <p className="tr-wait" role="alert">Dieses Bild konnte nicht geladen werden. Lade die Seite neu.</p>}
    {children}
  </div>;
}
