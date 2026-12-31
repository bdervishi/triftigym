# Gymora-Stadt: Daten für `/stadt`

Macht aus den Gebäudedaten von swisstopo die Datei `public/stadt/strasse-2.bin` (1,7 MB): Häuser, Gelände, Trottoirs, Dachhöhen, die Figur, drei Arten von Passanten und ein Auto.

1. In einem leeren Arbeitsordner von `data.geo.admin.ch` laden: swissBUILDINGS3D 3.0 (CityGML, Blätter 1091-41 und 1091-23), swissALTI3D (2 m, als `alti.tif`) und SWISSIMAGE (10 cm, als `dop.png`), Kachel 2682-1247.
2. Die Skripte dorthin kopieren. `python3 cut.py <blatt>.zip a.pkl`, dasselbe für `b.pkl`, dann `python3 mesh.py`, `mkdir web`, `python3 prep.py` (braucht numpy, scipy, Pillow).
3. `python3 pack.py <projekt>/public/stadt/strasse-2.bin` (braucht zusätzlich scikit-image und fast-simplification). Ändert sich die Grösse der Datei, `STREET_BYTES` in `lib/city/pack.ts` anpassen; ein Test prüft das.

`walker.py` formt die Figur und die Passanten, `auto.py` das Auto, alles aus einfachen Körpern. Es ist eigene Arbeit, keine fremden Modelle.
Browser behalten die Datei einen Tag lang. Passt eine neue nicht mehr zum alten Programm, bekommt sie die nächste Nummer im Namen.
Echt sind Lage, Höhe und Dachform der Häuser sowie das Gelände. Farben, Fenster, Läden, Bäume und Autos sind erfunden.
Wo die Stadt gezeigt wird, steht «© swisstopo» dabei. Die Rohdaten gehören nicht ins Repo.
