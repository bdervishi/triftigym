"""Gymora anonymous equipment-zone occupancy worker.

Reads a local/RTSP stream, detects and tracks people, and publishes only per-device
occupancy to Gymora. Frames and tracking IDs are never transmitted or persisted.

The worker keeps running through network outages, server errors and camera dropouts:
publishing happens in the background with backoff, the stream is reopened when it stalls,
and only the newest frame is analysed so the shown state does not lag behind.
While no fresh frame is analysed nothing is published, so Gymora shows the camera as offline
instead of an outdated state.
"""
import argparse
import os
import signal
import threading
import time

from models import POSE_MIN_VISIBILITY, MediaPipePose, ModelError, YoloxDetector, resolve_model
from occupancy import ConfigError, LatestFrameReader, Publisher, ZoneTracker, load_zones, save_snapshot, standing_point
from pose import PoseSessions, person_in_zone


class LoopingFileCapture:
    """Plays a local video file in real time and from the start again at its end (test feed)."""

    def __init__(self, cv2, path):
        self.cv2 = cv2
        self.capture = cv2.VideoCapture(path)
        fps = self.capture.get(cv2.CAP_PROP_FPS) or 0
        self.interval = 1.0 / fps if 0 < fps <= 120 else 1.0 / 25
        self.next_frame = time.monotonic()

    def isOpened(self):
        return self.capture.isOpened()

    def read(self):
        delay = self.next_frame - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        self.next_frame = max(self.next_frame + self.interval, time.monotonic())
        ok, frame = self.capture.read()
        if not ok:
            self.capture.set(self.cv2.CAP_PROP_POS_FRAMES, 0)
            ok, frame = self.capture.read()
        return ok, frame

    def release(self):
        self.capture.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--zones", help="JSON with camera_id and normalized device polygons (from the Gymora zone editor)")
    parser.add_argument("--snapshot", metavar="PATH", help="save one camera frame (e.g. kamera.jpg) for drawing zones, then exit")
    parser.add_argument("--source", default=os.getenv("CAMERA_RTSP_URL", ""), help="RTSP URL or local video path")
    parser.add_argument("--model", default="yolox_s.onnx",
                        help="YOLOX ONNX detector: yolox_s.onnx (default), yolox_tiny.onnx (faster, weaker on distant people) or a local path")
    parser.add_argument("--threads", type=int, default=0, help="CPU threads for detection (0 = all cores)")
    parser.add_argument("--confidence", type=float, default=0.35)
    parser.add_argument("--grace-seconds", type=float, default=12, help="'clearing' duration before a device counts as free")
    parser.add_argument("--leave-seconds", type=float, default=3, help="seconds without a person before a device counts as 'clearing'")
    parser.add_argument("--enter-seconds", type=float, default=3, help="seconds a person must stay before a free device counts as occupied")
    parser.add_argument("--publish-seconds", type=float, default=2)
    parser.add_argument("--max-fps", type=float, default=5, help="upper limit of analysed frames per second (CPU load)")
    parser.add_argument("--api-url", default=os.getenv("GYMORA_API_URL", ""))
    parser.add_argument("--no-pose", action="store_true", help="never count repetitions on this camera")
    args = parser.parse_args()
    if args.snapshot:
        if not args.source:
            raise SystemExit("Set --source or CAMERA_RTSP_URL first.")
        import cv2
        try:
            width, height = save_snapshot(cv2.VideoCapture, args.source, args.snapshot, cv2.imwrite)
        except ConfigError as error:
            raise SystemExit(str(error))
        print(f"Snapshot saved: {args.snapshot} ({width}x{height}). Load it in Gymora under 'Zonen & Kameras'; the image stays on your computer.", flush=True)
        return
    if not args.zones:
        raise SystemExit("Set --zones (worker configuration from Gymora) or use --snapshot.")
    token = os.getenv("LIVE_FLOOR_INGEST_TOKEN", "")
    if not args.source or not args.api_url or not token:
        raise SystemExit("Set --source, GYMORA_API_URL, and LIVE_FLOOR_INGEST_TOKEN first.")
    if not args.api_url.startswith(("https://", "http://localhost", "http://127.0.0.1")):
        raise SystemExit("GYMORA_API_URL must use https:// so the ingest token is never sent unencrypted.")
    try:
        camera_id, devices = load_zones(args.zones)
    except ConfigError as error:
        raise SystemExit(str(error))

    import cv2
    import numpy as np
    import supervision as sv

    try:
        model = YoloxDetector(resolve_model(args.model), threads=args.threads or None)
    except ModelError as error:
        raise SystemExit(str(error))
    tracker = sv.ByteTrack()
    zones = ZoneTracker([device["device_id"] for device in devices], grace_seconds=args.grace_seconds, leave_seconds=args.leave_seconds, enter_seconds=args.enter_seconds)
    is_file = os.path.isfile(args.source)
    reader = LatestFrameReader((lambda source: LoopingFileCapture(cv2, source)) if is_file else cv2.VideoCapture, args.source)
    publisher = Publisher(args.api_url, token)
    # Repetition counting runs only for sets members start in the app; without one, no pose model is loaded.
    sessions = None if args.no_pose else PoseSessions(args.api_url, token, camera_id, min_confidence=POSE_MIN_VISIBILITY)
    pose_model = None
    zones_by_id = {device["device_id"]: device["polygon"] for device in devices}

    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())

    reader.start()
    publisher.start()
    if sessions:
        sessions.start()
    print(f"Gymora worker running for {len(devices)} zones; frames remain on this machine.", flush=True)
    polygons = {}
    sequence = 0
    last_analysed = 0.0
    last_publish = 0.0
    min_interval = 1.0 / args.max_fps if args.max_fps > 0 else 0.0
    try:
        while not stop.is_set():
            wait = last_analysed + min_interval - time.monotonic()
            if wait > 0:
                stop.wait(wait)
                continue
            sequence, frame = reader.latest(sequence)
            if frame is None:
                stop.wait(0.05)
                continue
            try:
                height, width = frame.shape[:2]
                if (width, height) not in polygons:
                    polygons = {(width, height): {
                        device["device_id"]: np.asarray([[int(x * width), int(y * height)] for x, y in device["polygon"]], dtype="int32")
                        for device in devices
                    }}
                boxes, scores = model(frame, confidence=args.confidence)
                detections = tracker.update_with_detections(
                    sv.Detections(xyxy=boxes, confidence=scores, class_id=np.zeros(len(boxes), dtype=int))
                )
                feet = [standing_point(box, width, height) for box in detections.xyxy]
                shapes = polygons[(width, height)]
                present = {
                    device_id: any(cv2.pointPolygonTest(shape, (x * width, y * height), False) >= 0 for x, y in feet)
                    for device_id, shape in shapes.items()
                }
            except Exception as error:  # a broken frame must not stop the worker
                print(f"Frame skipped: {type(error).__name__}: {error}", flush=True)
                continue
            now = time.monotonic()
            last_analysed = now
            zones.update(present, now)
            with_sets = sessions.active_devices() & zones_by_id.keys() if sessions else set()
            if with_sets:
                try:
                    if pose_model is None:
                        pose_model = MediaPipePose()
                    people = boxes.tolist()
                    estimated = {}  # one pose run per person and frame, even if they reach several zones

                    def estimate(box):
                        if tuple(box) not in estimated:
                            estimated[tuple(box)] = pose_model(frame, box)
                        return estimated[tuple(box)]

                    for device_id in with_sets:
                        zone = [(x * width, y * height) for x, y in zones_by_id[device_id]]
                        keypoints = person_in_zone(people, zone, estimate, min_confidence=POSE_MIN_VISIBILITY)
                        sessions.observe(device_id, keypoints, now)
                except Exception as error:  # counting must never stop the occupancy display
                    print(f"Pose frame skipped: {type(error).__name__}: {error}", flush=True)
            if now - last_publish >= args.publish_seconds:
                publisher.submit({"camera_id": camera_id, "observations": zones.observations(args.confidence)})
                last_publish = now
    finally:
        reader.stop()
        publisher.stop()
        if sessions:
            sessions.stop()
        print("Gymora worker stopped.", flush=True)


if __name__ == "__main__":
    main()
