"""Gymora anonymous equipment-zone occupancy worker.

Reads a local/RTSP stream, detects and tracks people, and publishes only per-device
occupancy to Gymora. Frames and tracking IDs are never transmitted or persisted.
"""
import argparse
import json
import os
import time
from datetime import datetime, timezone

import cv2
import numpy as np
import requests
import supervision as sv
from ultralytics import YOLO


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--zones", required=True, help="JSON with camera_id and normalized device polygons")
    parser.add_argument("--source", default=os.getenv("CAMERA_RTSP_URL", ""), help="RTSP URL or local video path")
    parser.add_argument("--model", default="yolo11n.pt")
    parser.add_argument("--confidence", type=float, default=0.35)
    parser.add_argument("--grace-seconds", type=float, default=12)
    parser.add_argument("--publish-seconds", type=float, default=2)
    parser.add_argument("--api-url", default=os.getenv("GYMORA_API_URL", ""))
    args = parser.parse_args()
    token = os.getenv("LIVE_FLOOR_INGEST_TOKEN", "")
    if not args.source or not args.api_url or not token:
        raise SystemExit("Set --source, GYMORA_API_URL, and LIVE_FLOOR_INGEST_TOKEN first.")

    with open(args.zones, encoding="utf-8") as file:
        config = json.load(file)
    camera_id = config["camera_id"]
    devices = config["devices"]
    for device in devices:
        if len(device.get("polygon", [])) < 3:
            raise SystemExit(f"Device {device.get('name')} needs a polygon with at least 3 points.")
    model = YOLO(args.model)
    tracker = sv.ByteTrack()
    states = {device["device_id"]: {"occupancy": "available", "last_person": 0.0, "occupied_since": None} for device in devices}
    capture = cv2.VideoCapture(args.source)
    if not capture.isOpened():
        raise SystemExit("Could not open camera/video source.")
    last_publish = 0.0
    print(f"Gymora worker running for {len(devices)} zones; frames remain on this machine.")
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                if os.path.isfile(args.source):
                    capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                time.sleep(1)
                continue
            height, width = frame.shape[:2]
            result = model.predict(frame, classes=[0], conf=args.confidence, verbose=False)[0]
            detections = sv.Detections.from_ultralytics(result)
            detections = tracker.update_with_detections(detections)
            foot_points = detections.get_anchors_coordinates(anchor=sv.Position.BOTTOM_CENTER)
            for device in devices:
                polygon = [[int(x * width), int(y * height)] for x, y in device["polygon"]]
                inside = [cv2.pointPolygonTest(np.asarray(polygon, dtype="int32"), (float(point[0]), float(point[1])), False) >= 0 for point in foot_points]
                person_present = any(inside)
                state = states[device["device_id"]]
                if person_present:
                    state["last_person"] = time.monotonic()
                    if state["occupancy"] != "occupied":
                        state["occupied_since"] = now_iso()
                    state["occupancy"] = "occupied"
                elif state["occupancy"] == "occupied":
                    state["occupancy"] = "clearing"
                elif state["occupancy"] == "clearing" and time.monotonic() - state["last_person"] >= args.grace_seconds:
                    state["occupancy"] = "available"
                    state["occupied_since"] = None

            if time.monotonic() - last_publish >= args.publish_seconds:
                payload = {"camera_id": camera_id, "observations": [
                    {"device_id": d["device_id"], "occupancy": states[d["device_id"]]["occupancy"], "confidence": args.confidence if states[d["device_id"]]["occupancy"] == "occupied" else None, "occupied_since": states[d["device_id"]]["occupied_since"]}
                    for d in devices
                ]}
                response = requests.post(args.api_url.rstrip("/") + "/api/live-floor", json=payload, headers={"Authorization": f"Bearer {token}"}, timeout=5)
                response.raise_for_status()
                last_publish = time.monotonic()
    finally:
        capture.release()


if __name__ == "__main__":
    main()
