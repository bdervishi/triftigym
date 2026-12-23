"""Zeigt, was das Kamera-Programm sieht: Zonen, erkannte Personen und den Punkt, der zählt (Füsse).

Aufruf:  python zone_check.py --source "http://…/video" --zones gymora-zones-….json
Nach dem Countdown in eine Zone stellen. Das Ergebnis steht im Terminal und als Bild in pruefung.jpg.
Das Bild bleibt auf diesem Rechner; es wird nichts gesendet.
"""
import argparse
import os
import time

from occupancy import CUT_OFF, standing_point

MIN_SCORE = 0.35  # same threshold as worker.py
WEAK_SCORE = 0.12
TURNS = {90: "ROTATE_90_CLOCKWISE", 180: "ROTATE_180", 270: "ROTATE_90_COUNTERCLOCKWISE"}


def inside(point, polygon):
    """Is a normalized point inside a normalized polygon (edge cases do not matter here)?"""
    x, y = point
    result = False
    for (x1, y1), (x2, y2) in zip(polygon, polygon[1:] + polygon[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            result = not result
    return result


def verdict(people, turned, devices):
    """People and the best score in a turned picture -> (code, advice). ``people``: [(score, foot x, foot y)], normalized."""
    sure = [person for person in people if person[0] >= MIN_SCORE]
    best = max((person[0] for person in people), default=0.0)
    if not sure and turned[1] >= MIN_SCORE and turned[1] > best + 0.1:
        return "turned", f"Das Bild ist gedreht ({turned[0]} Grad). Handy ins Querformat drehen, neues Standbild aufnehmen und die Zonen neu zeichnen."
    if not sure:
        if best >= WEAK_SCORE:
            return "weak", f"Eine Person ist nur unsicher erkannt ({best:.0%}, nötig sind {MIN_SCORE:.0%}). Mehr Licht machen und den ganzen Körper ins Bild nehmen."
        return "nobody", "Keine Person erkannt. Den ganzen Körper ins Bild nehmen, mehr Licht machen, weiter weg stehen."
    hits = sorted({device["name"] for _, x, y in sure for device in devices if inside(standing_point((x, 0, x, y), 1, 1), device["polygon"])})
    if hits:
        return "hit", "Person steht in der Zone: " + ", ".join(hits) + "."
    if any(y >= CUT_OFF for _, _, y in sure):
        return "cut", "Person erkannt, aber die Füsse sind unten abgeschnitten. Die Zone bis ganz an den unteren Bildrand ziehen, oder die Kamera höher stellen und die Zonen neu zeichnen."
    return "outside", "Person erkannt, aber die Füsse (roter Punkt) sind ausserhalb der Zonen. Die Zone auf den Boden um den roten Punkt zeichnen."


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default=os.getenv("CAMERA_RTSP_URL", ""))
    parser.add_argument("--zones", required=True)
    parser.add_argument("--out", default="pruefung.jpg")
    parser.add_argument("--countdown", type=int, default=10)
    parser.add_argument("--seconds", type=float, default=12)
    parser.add_argument("--model", default="yolox_s.onnx")
    args = parser.parse_args()

    import cv2
    import numpy as np

    from models import YoloxDetector, resolve_model
    from occupancy import LatestFrameReader, load_zones

    _, devices = load_zones(args.zones)
    model = YoloxDetector(resolve_model(args.model))
    reader = LatestFrameReader(cv2.VideoCapture, args.source)
    reader.start()
    print(f"In {args.countdown} Sekunden geht es los. Bitte in eine Zone stellen und stehen bleiben.", flush=True)
    time.sleep(args.countdown)
    print("Prüfung läuft …", flush=True)

    sequence, frames, codes = 0, 0, {}
    shown = None  # (score, frame, people, advice) of the clearest moment
    end = time.monotonic() + args.seconds
    while time.monotonic() < end:
        sequence, frame = reader.latest(sequence)
        if frame is None:
            time.sleep(0.05)
            continue
        frames += 1
        height, width = frame.shape[:2]
        boxes, scores = model(frame, confidence=WEAK_SCORE)
        people = [(float(s), float((b[0] + b[2]) / 2 / width), float(b[3] / height)) for b, s in zip(boxes, scores)]
        turned = (0, 0.0)
        if max(scores, default=0.0) < MIN_SCORE:
            for angle, name in TURNS.items():
                _, other = model(cv2.rotate(frame, getattr(cv2, name)), confidence=WEAK_SCORE)
                turned = max(turned, (angle, float(max(other, default=0.0))), key=lambda item: item[1])
        code, advice = verdict(people, turned, devices)
        codes.setdefault(code, [0, advice])[0] += 1
        score = max([float(s) for s in scores] + [turned[1] * 0.5]) + (1 if code == "hit" else 0)
        if shown is None or score > shown[0]:
            shown = (score, frame.copy(), [(b, float(s)) for b, s in zip(boxes, scores)])
    reader.stop()
    if not frames:
        raise SystemExit("Kein Bild von der Kamera erhalten. Läuft der Server auf dem Handy, und stimmt die Adresse?")

    _, frame, people = shown
    height, width = frame.shape[:2]
    line = max(2, width // 400)
    for device in devices:
        shape = np.asarray([[int(x * width), int(y * height)] for x, y in device["polygon"]], dtype="int32")
        cv2.polylines(frame, [shape], True, (80, 220, 60), line)
        text = device["name"].replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
        cv2.putText(frame, text, (int(shape[:, 0].min()) + 6, int(shape[:, 1].min()) + 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (80, 220, 60), 2)
    for (x1, y1, x2, y2), score in people:
        color = (255, 160, 0) if score >= MIN_SCORE else (160, 160, 160)
        cv2.rectangle(frame, (int(x1), int(y1)), (int(x2), int(y2)), color, line)
        cv2.putText(frame, f"{score:.0%}", (int(x1) + 6, max(24, int(y1) + 26)), cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)
        foot_x, foot_y = standing_point((x1, y1, x2, y2), width, height)
        cv2.circle(frame, (int(foot_x * width), int(foot_y * height)), max(7, width // 120), (0, 0, 255), -1)
    cv2.imwrite(args.out, frame)

    print(f"\nBild {width}x{height}, {frames} Aufnahmen geprüft:")
    for code, (count, advice) in sorted(codes.items(), key=lambda item: -item[1][0]):
        print(f"  {count / frames:4.0%}  [{code}] {advice}")
    print(f"\nGrün = Zonen, blau = erkannte Person, roter Punkt = Füsse. Bild: {args.out} (bleibt auf diesem Rechner)", flush=True)


if __name__ == "__main__":
    main()
