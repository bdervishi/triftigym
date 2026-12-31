# Probebild «Gymora-Stadt»

Zeichnet eine Zürcher Strasse aus den Gebäudedaten von swisstopo im Browser. Nur ein Versuch, kein Teil der App.

1. In einem leeren Arbeitsordner von `data.geo.admin.ch` laden: swissBUILDINGS3D 3.0 (CityGML, Blätter 1091-41 und 1091-23), swissALTI3D (2 m, als `alti.tif`) und SWISSIMAGE (als `dop.png`), Kachel 2682-1247.
2. `python3 cut.py <blatt>.zip a.pkl`, dasselbe für `b.pkl`, dann `python3 mesh.py`, `mkdir web` und `python3 prep.py` (braucht numpy, scipy, Pillow).
3. `index.html`, `stadt.js` und `bild.cjs` nach `web/` kopieren, dort `npm i three@0.188`, dann `node bild.cjs ../probe "ss=1.5"`.

Echt sind Lage, Höhe und Dachform der Häuser sowie das Gelände. Farben, Fenster, Läden, Bäume und Autos sind erfunden.
Wo das Bild gezeigt wird, steht «© swisstopo» dabei. Die Datendateien gehören nicht ins Repo.
