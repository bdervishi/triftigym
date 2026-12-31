"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { filmPosition, nearestReady, packOrder, readPackHead } from "@/lib/domain/scroll-pack";
import "./scroll-film.css";

const FPS = 24;
/** Decoded pictures kept around the current one; more would only fill the memory of a phone. */
const AHEAD = 7, KEEP = 14;

type Pack = { count: number; first: number; step: number; blobs: (Blob | undefined)[] };

/** Fetches the pictures and hands them over one by one while the file is still arriving. */
async function loadPack(url: string, signal: AbortSignal, arrived: (pack: Pack) => void) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) return;
  const reader = response.body.getReader();
  let data = new Uint8Array(0), filled = 0, next = 0, offset = 0;
  let pack: Pack | null = null, order: number[] = [], sizes: number[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    if (filled + value.length > data.length) { const bigger = new Uint8Array(Math.max(filled + value.length, data.length)); bigger.set(data.subarray(0, filled)); data = bigger; }
    data.set(value, filled); filled += value.length;
    if (!pack) {
      const head = readPackHead(data.subarray(0, filled));
      if (!head) continue;
      pack = { count: head.count, first: head.first, step: head.step, blobs: Array(head.count) }; order = packOrder(head.count); sizes = head.sizes; offset = head.bytes;
      const whole = new Uint8Array(Math.max(filled, head.bytes + sizes.reduce((sum, size) => sum + size, 0))); whole.set(data.subarray(0, filled)); data = whole;
    }
    const before = next;
    while (next < pack.count && offset + sizes[next] <= filled) { pack.blobs[order[next]] = new Blob([data.slice(offset, offset + sizes[next])], { type: "image/webp" }); offset += sizes[next]; next++; }
    if (next > before) arrived(pack);
  }
}

/**
 * A film that plays while the page is scrolled, and backwards on the way up. The words stand beside it as text.
 * Whoever wants less motion gets the children instead (the same film with a play button); the style sheet decides that.
 */
export function ScrollFilm({ name, title, lines, note, next, action, children }: { name: string; title: string; lines: { from: number; text: string }[]; note: string; next: string; action: ReactNode; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [line, setLine] = useState(-1);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const box = track.current!, view = stage.current!, sheet = canvas.current!, brush = sheet.getContext("2d");
    const wide = window.matchMedia("(min-aspect-ratio: 1/1)");
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    let pack: Pack | null = null, stop = new AbortController(), near = false, frame = 0, current = 0, drawn = -1;
    const pictures = new Map<number, ImageBitmap | null>();
    const forget = () => { pictures.forEach(picture => picture?.close()); pictures.clear(); drawn = -1; };

    function fetchPack() {
      stop.abort(); stop = new AbortController(); pack = null; forget(); sheet.classList.remove("is-ready");
      if (saving || !("createImageBitmap" in window)) return;
      const signal = stop.signal;
      loadPack(`/filme/${name}-scroll-${wide.matches ? "quer" : "hoch"}.bin`, signal, now => { if (!signal.aborted) { pack = now; wake(); } }).catch(() => { /* Without the pictures the still one and the words remain. */ });
    }
    /** Phones: full width, standing on the lower edge. Wide screens: filled, the action a little right of the middle. */
    function draw(picture: ImageBitmap) {
      const { width, height } = sheet, scale = wide.matches ? Math.max(width / picture.width, height / picture.height) : width / picture.width;
      const w = picture.width * scale, h = picture.height * scale;
      brush?.clearRect(0, 0, width, height);
      brush?.drawImage(picture, wide.matches ? (width - w) * .62 : 0, wide.matches ? (height - h) / 2 : height - h, w, h);
      sheet.classList.add("is-ready");
    }
    function prepare(index: number) {
      const from = pack, blob = from?.blobs[index];
      if (!from || !blob || pictures.has(index)) return;
      pictures.set(index, null);
      createImageBitmap(blob).then(picture => { if (pack !== from || !pictures.has(index)) { picture.close(); return; } pictures.set(index, picture); wake(); }).catch(() => { /* stays on the picture before */ });
    }
    function tick() {
      frame = 0;
      const count = pack?.count ?? 160, room = box.offsetHeight - view.offsetHeight;
      const target = filmPosition(room > 0 ? -box.getBoundingClientRect().top / room : 0, count);
      current = Math.abs(target - current) < .3 ? target : current + (target - current) * .22;
      const at = Math.round(current), time = ((pack?.first ?? 6) + current * (pack?.step ?? 3)) / FPS;
      setLine(current <= 0 ? -1 : lines.filter(item => item.from <= time).length - 1);
      setOver(current >= count - 5); // the button waits until the last number stands, it would cover it on a phone
      if (pack) {
        const from = pack;
        for (let away = 0; away <= AHEAD; away++) for (const index of [at + away, at - away]) prepare(index);
        const closest = nearestReady(at, count, index => Boolean(from.blobs[index])); if (closest !== null) prepare(closest);
        const show = nearestReady(at, count, index => Boolean(pictures.get(index)));
        if (show !== null && show !== drawn) { draw(pictures.get(show)!); drawn = show; }
        pictures.forEach((picture, index) => { if (Math.abs(index - at) > KEEP && index !== show && index !== closest) { picture?.close(); pictures.delete(index); } });
      }
      if (current !== target) wake();
    }
    function wake() { if (near && !frame) frame = requestAnimationFrame(tick); }
    function fit() { const sharp = Math.min(window.devicePixelRatio || 1, 1.5); sheet.width = Math.round(view.clientWidth * sharp); sheet.height = Math.round(view.clientHeight * sharp); drawn = -1; wake(); }

    const size = new ResizeObserver(fit); size.observe(view);
    // Nothing is loaded before somebody comes close; with reduced motion the box has no size and is never seen.
    const seen = new IntersectionObserver(entries => {
      const now = entries[entries.length - 1].isIntersecting;
      if (now && !near && !pack && box.offsetHeight) fetchPack();
      near = now; wake();
    }, { rootMargin: "60% 0px" });
    seen.observe(box);
    wide.addEventListener("change", fetchPack); window.addEventListener("scroll", wake, { passive: true });
    return () => { size.disconnect(); seen.disconnect(); wide.removeEventListener("change", fetchPack); window.removeEventListener("scroll", wake); cancelAnimationFrame(frame); stop.abort(); forget(); };
  }, [name, lines]);

  return <>
    <section className="sf" ref={track} aria-label={title}>
      <div className="sf-stage" ref={stage}>
        <picture>
          <source media="(min-aspect-ratio: 1/1)" srcSet={`/filme/${name}-scroll-quer.webp`} />
          <img src={`/filme/${name}-scroll-hoch.webp`} alt="" loading="lazy" />
        </picture>
        <canvas ref={canvas} aria-hidden="true" />
        <div className="sf-words">
          <h2 className={line < 0 ? "is-on" : line === 0 ? "is-past" : ""}>{title}</h2>
          <ol className="sr-only">{lines.map(item => <li key={item.text}>{item.text.replaceAll("*", "")}</li>)}</ol>
          <div aria-hidden="true">{lines.map((item, index) => <p key={item.text} className={index === line ? "is-on" : index < line ? "is-past" : ""}>{item.text.split("*").map((part, at) => at % 2 ? <b key={at}>{part}</b> : part)}</p>)}</div>
        </div>
        <div className={`sf-action ${over ? "is-on" : ""}`}>{action}</div>
        <div className="sf-foot"><p>{note}</p><a href={next}>Film überspringen</a></div>
      </div>
    </section>
    <div className="sf-calm">{children}</div>
  </>;
}
