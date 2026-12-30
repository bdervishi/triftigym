# Logo-Animation

9,5 Sekunden, 60 Bilder pro Sekunde, aus den Formen von `public/branding/gymora-logo.svg`.

In einem Arbeitsordner ausserhalb des Projekts (Kopie dieses Ordners), mit Node, Playwright, Python (numpy) und ffmpeg:

    npm i three@0.170
    node render.js 1080 1920 hoch 60 all:9.5 4
    node render.js 1920 1080 quer 60 all:9.5 4
    python3 ton.py
    ffmpeg -framerate 60 -i hoch/%04d.png -i ton.wav -c:v libx264 -crf 17 -pix_fmt yuv420p -c:a aac -shortest logo-hoch.mp4
