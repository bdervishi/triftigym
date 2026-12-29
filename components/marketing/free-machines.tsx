import Image from "next/image";

/** Where the consoles stand in the picture, in percent of its size (treadmills printed by tools/tour-demo/stills.py). */
const SPOTS: [number, number][] = [[83.3, 39.6], [68.8, 40.4], [11.8, 47.5]];

/** What Live Floor would show for the machines in the picture: nobody is training, so every one is free. */
export function FreeMachines() {
  return <div className="hm-machines"><Image src="/szenen/laufband.webp" alt="Reihe freier Laufbänder am Fenster des Beispielstudios" width={2000} height={1100} sizes="(max-width: 960px) 100vw, 1184px" />
    {SPOTS.map(([left, top]) => <span key={left} style={{ left: `${left}%`, top: `${top}%` }}><i /><b>Frei</b></span>)}</div>;
}
