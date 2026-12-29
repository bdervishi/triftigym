import type { CSSProperties } from "react";
import Image from "next/image";

/** Letters as large as the wall allows, in percent of its width: limited by the longest word and by the area. */
export function signSize(name: string) {
  const longest = Math.max(...name.split(/[\s-]+/).map(word => word.length), 1);
  return Math.round(Math.max(3, Math.min(12.5, 78 / (0.6 * longest), Math.sqrt(2100 / Math.max(1, name.length)))) * 10) / 10;
}

/** The reception of the sample studio. The name goes on like a neon sign while it is typed. */
export function StudioWall({ name, place }: { name: string; place?: string }) {
  const text = name.trim().slice(0, 60);
  return <aside className="po-wall" aria-hidden="true"><div className="po-scene">
    <Image src="/szenen/empfang.webp" alt="" width={1200} height={1410} sizes="(max-width: 960px) 100vw, 50vw" priority />
    <i className={text ? "po-glow is-on" : "po-glow"} />
    <p className={text ? "po-sign is-on" : "po-sign"}><strong style={{ "--size": signSize(text || "Dein Studio") } as CSSProperties}>{text || "Dein Studio"}</strong>{place?.trim() && <span>{place.trim().slice(0, 40)}</span>}</p>
  </div><small>Vorschau, am Computer erzeugt</small></aside>;
}
