"use client";
import Image from "next/image";
import { Play } from "lucide-react";
import { useRef, useState } from "react";

/** Nothing of the film is loaded until somebody asks for it. */
export function FilmPlayer({ name, title, seconds }: { name: string; title: string; seconds: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  function start() {
    setStarted(true);
    video.current?.focus();
    video.current?.play().catch(() => { /* The browser wants another tap: its own controls are visible now. */ });
  }
  return <div className="hm-screen">
    <video ref={video} src={`/filme/${name}.mp4`} preload="none" playsInline controls={started} tabIndex={started ? 0 : -1} aria-hidden={!started} aria-label={`Film: ${title}`} />
    {!started && <button type="button" onClick={start}><Image src={`/filme/${name}.webp`} alt="" fill sizes="(max-width: 960px) 420px, 380px" /><span><Play size={18} fill="currentColor" aria-hidden="true" />Film abspielen ({seconds} Sekunden)</span></button>}
  </div>;
}
