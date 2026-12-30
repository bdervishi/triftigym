import type { ReactNode } from "react";
import { FilmPlayer } from "@/components/marketing/film-player";
import texts from "@/tools/filme/texte.json";

/** A short film beside its headline. Its sentences are part of the picture, so they are offered as text as well. */
export function Film({ name, title, children }: { name: keyof typeof texts; title: string; children: ReactNode }) {
  const { ende, saetze, web } = texts[name];
  const lines = [...saetze.map(line => String(line[2])), ...web].map(line => line.replaceAll("*", ""));
  return <section className="hm-film" id="film"><div><h2>{title}</h2>{children}
    <details><summary>Film als Text lesen</summary><ol>{lines.map(line => <li key={line}>{line}</li>)}</ol></details></div>
    <FilmPlayer name={name} title={title} seconds={Math.round(ende)} /></section>;
}
