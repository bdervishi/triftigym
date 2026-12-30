import type { ReactNode } from "react";
import { FilmPlayer } from "@/components/marketing/film-player";
import texts from "@/tools/filme/texte.json";
import "./film.css";

export type FilmName = keyof typeof texts;

/** Only the picture, to stand beside a paragraph that says what it is about. Goes together with FilmText. */
export function FilmScreen({ name, title }: { name: FilmName; title: string }) {
  return <FilmPlayer name={name} title={title} seconds={Math.round(texts[name].ende)} />;
}

/** The sentences of a film are part of its picture, so they are offered as text as well. */
export function FilmText({ name }: { name: FilmName }) {
  const { saetze, web } = texts[name];
  const lines = [...saetze.map(line => String(line[2])), ...web].map(line => line.replaceAll("*", ""));
  return <details className="hm-film-text"><summary>Film als Text lesen</summary><ol>{lines.map((line, index) => <li key={index}>{line}</li>)}</ol></details>;
}

/** A short film beside its headline. */
export function Film({ name, title, children }: { name: FilmName; title: string; children: ReactNode }) {
  return <section className="hm-film"><div><h2>{title}</h2>{children}<FilmText name={name} /></div><FilmScreen name={name} title={title} /></section>;
}
