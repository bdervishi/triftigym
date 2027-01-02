# Fremde Teile und ihre Lizenzen

Stand: 2. Januar 2027. Geprüft in den Paketen selbst, bei Python-Paketen auf pypi.org. Kommt ein Teil dazu, gehört es in diese Liste.

## Gymora-Stadt und Fadenjagd (`/stadt`)

| Teil | Version | Lizenz | Wofür |
| --- | --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) | 0.188.0 | MIT | Zeichnet die Strasse |
| swissBUILDINGS3D 3.0, swissALTI3D, SWISSIMAGE | Kachel 2682-1247 | Offene Geodaten, Quelle nennen: «© swisstopo» | Lage, Höhe und Dachform der Häuser, Gelände |

Alles andere ist eigene Arbeit: Figuren, Velo, Autos, Läden und Oberflächen, die Spielregeln, das Umfallen und Rollen der Gegenstände (`debris.ts`), Funken und Warnstreifen (`show.ts`), Geräusche und Musik (`sound.ts`, im Browser berechnet, keine Aufnahmen).

Geprüft und nicht verwendet: Jolt Physics, Recast Navigation, Voxel Tools, Terrain3D, Effekseer, ozz-animation, FastNoiseLite, Material Maker, meshoptimizer, Hazel. Davon ist kein Code im Projekt.

## Rätsel «Der grüne Faden» (`/spiel`)

| Teil | Lizenz | Wofür |
| --- | --- | --- |
| [Blood](https://github.com/anomalyco/blood), Teile der Standardbibliothek in `faden.wasm` | MIT, Text in `public/spiel/LICENSE.txt` | Spielregeln |

## Website und App

| Teil | Version | Lizenz |
| --- | --- | --- |
| Next.js | 15.5.29 | MIT |
| React, React DOM | 19.2.8 | MIT |
| Supabase (`supabase-js`, `ssr`) | 2.120.0, 0.12.7 | MIT |
| Stripe für Node | 17.7.0 | MIT |
| Capacitor (Core, Android, iOS) | 9.2.0 | MIT |
| Lucide (Symbole) | 0.475.0 | ISC |
| qrcode | 1.5.4 | MIT |
| Zod | 4.6.7 | MIT |
| Schriften Bricolage Grotesque, Instrument Sans, JetBrains Mono (Fontsource) | 5.3 | SIL Open Font License 1.1 |

Diese Pakete bringen weitere mit: MIT, ISC, BSD, 0BSD und Apache-2.0. Zwei Ausnahmen: `caniuse-lite` (CC-BY-4.0, nur beim Bauen) und die Bildbibliothek libvips in `sharp` (LGPL-3.0-or-later, läuft unverändert auf dem Server). Neu auflisten: `npm ls --omit=dev --all`.

Nur beim Entwickeln: TypeScript (Apache-2.0), ESLint, Vitest und Capacitor CLI (MIT).

## Kamera-Programm (`live-floor-worker`)

| Teil | Lizenz |
| --- | --- |
| YOLOX (Megvii), Modell | Apache-2.0 |
| MediaPipe 0.10.21, absl-py, FlatBuffers, Requests, OpenCV | Apache-2.0 |
| supervision, ONNX Runtime, attrs | MIT |
| NumPy | BSD-3-Clause und weitere offene Lizenzen |
| Protocol Buffers | BSD-3-Clause |
