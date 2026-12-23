"""Building blocks of the Gymora Live Floor worker that do not need a camera or a model.

* ``load_zones`` validates a downloaded worker configuration.
* ``standing_point`` says which point of a detected person must lie in a zone.
* ``ZoneTracker`` turns per-frame "person in zone" flags into stable device states.
* ``Publisher`` sends the newest state in the background; network errors never stop the worker.
* ``LatestFrameReader`` always hands out the newest camera frame and reconnects a dropped stream.
* ``save_snapshot`` stores one still image for drawing the zones in Gymora (never uploaded by the worker).
"""
import json
import threading
import time
import uuid
from datetime import datetime, timezone


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class ConfigError(ValueError):
    pass


def load_zones(path):
    try:
        with open(path, encoding="utf-8") as file:
            config = json.load(file)
    except (OSError, json.JSONDecodeError) as error:
        raise ConfigError(f"Zone file {path} cannot be read: {error}") from error
    try:
        camera_id = str(uuid.UUID(str(config["camera_id"])))
    except (KeyError, TypeError, ValueError) as error:
        raise ConfigError("camera_id must be the UUID of the camera in Gymora.") from error
    devices = config.get("devices")
    if not isinstance(devices, list) or not devices:
        raise ConfigError("The zone file contains no devices. Draw at least one device zone in Gymora first.")
    if len(devices) > 100:
        raise ConfigError("One camera can report at most 100 devices.")
    seen = set()
    for device in devices:
        name = device.get("name") or device.get("device_id")
        try:
            device_id = str(uuid.UUID(str(device.get("device_id"))))
        except ValueError as error:
            raise ConfigError(f"Device {name} has no valid device_id.") from error
        if device_id in seen:
            raise ConfigError(f"Device {name} appears twice.")
        seen.add(device_id)
        device["device_id"] = device_id
        polygon = device.get("polygon") or []
        if len(polygon) < 3:
            raise ConfigError(f"Device {name} needs a polygon with at least 3 points.")
        for point in polygon:
            if len(point) != 2 or not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in point):
                raise ConfigError(f"Device {name}: polygon points must be normalised [x, y] values between 0 and 1.")
    return camera_id, devices


CUT_OFF = 0.98  # a box that ends below this height of the picture has its feet outside the picture


def standing_point(box, width, height):
    """Normalized [x, y] of where a person stands: the bottom centre of the box.

    When the lower picture edge cuts off the feet, the box ends at or beyond the edge and its bottom centre would lie
    in no zone at all. Then a point just above the edge counts, so a zone drawn down to the edge still works.
    """
    x = min(max((float(box[0]) + float(box[2])) / 2 / width, 0.0), 1.0)
    y = float(box[3]) / height
    return x, (0.96 if y >= CUT_OFF else y)


class ZoneTracker:
    """occupied -> clearing after ``leave_seconds`` without a person -> available after ``grace_seconds``.

    A free device becomes occupied only after a person stayed for ``enter_seconds``, so somebody walking past
    does not count. Gaps of up to a second in that time are missed detections, not a new visit.
    ``leave_seconds`` bridges single frames in which the detector misses a person, so a device in use
    does not flicker to "clearing".
    """

    def __init__(self, device_ids, grace_seconds=12.0, leave_seconds=3.0, enter_seconds=3.0):
        self.grace_seconds = grace_seconds
        self.leave_seconds = leave_seconds
        self.enter_seconds = enter_seconds
        self.states = {device_id: {"occupancy": "available", "last_person": None, "occupied_since": None} for device_id in device_ids}
        self.arrivals = {}  # device_id -> (first seen, last seen) of a person who may only be passing

    def update(self, present, now):
        for device_id, state in self.states.items():
            if present.get(device_id):
                if state["occupancy"] == "available":
                    first, last = self.arrivals.get(device_id, (now, now))
                    if now - last > 1.0:
                        first = now
                    self.arrivals[device_id] = (first, now)
                    if now - first < self.enter_seconds:
                        continue
                    del self.arrivals[device_id]
                if state["occupancy"] == "available" or state["occupied_since"] is None:
                    state["occupied_since"] = now_iso()
                state["occupancy"] = "occupied"
                state["last_person"] = now
                continue
            if state["last_person"] is None:
                continue
            absent = now - state["last_person"]
            if absent >= self.leave_seconds + self.grace_seconds:
                state["occupancy"] = "available"
                state["occupied_since"] = None
                state["last_person"] = None
            elif absent >= self.leave_seconds:
                state["occupancy"] = "clearing"

    def observations(self, confidence):
        """What Gymora receives. A confidence exists only while somebody is there; without one the field is left out."""
        result = []
        for device_id, state in self.states.items():
            item = {
                "device_id": device_id,
                "occupancy": state["occupancy"],
                "occupied_since": state["occupied_since"] if state["occupancy"] != "available" else None,
            }
            if state["occupancy"] == "occupied":
                item["confidence"] = confidence
            result.append(item)
        return result


def _default_post(url, json_body, headers, timeout):
    import requests  # imported lazily so the logic can be tested without the dependency

    return requests.post(url, json=json_body, headers=headers, timeout=timeout)


class Publisher:
    """Sends only the newest payload; retries with exponential backoff and never raises into the caller."""

    def __init__(self, api_url, token, post=None, log=print, min_backoff=2.0, max_backoff=60.0, retry_cap=15.0, timeout=5.0, sleep=None):
        self.url = api_url.rstrip("/") + "/api/live-floor"
        self.headers = {"Authorization": f"Bearer {token}"}
        self.post = post or _default_post
        self.log = log
        self.min_backoff = min_backoff
        self.max_backoff = max_backoff
        self.retry_cap = retry_cap  # outages: retry at least this often so the floor is back quickly
        self.timeout = timeout
        self._sleep = sleep
        self._pending = None
        self._condition = threading.Condition()
        self._stopped = threading.Event()
        self._failures = 0
        self._last_problem = None
        self._thread = None

    def submit(self, payload):
        with self._condition:
            self._pending = payload
            self._condition.notify()

    def start(self):
        self._thread = threading.Thread(target=self._run, name="gymora-publisher", daemon=True)
        self._thread.start()

    def stop(self, timeout=5.0):
        self._stopped.set()
        with self._condition:
            self._condition.notify()
        if self._thread:
            self._thread.join(timeout)

    def _wait(self, seconds):
        if self._sleep:
            self._sleep(seconds)
        else:
            self._stopped.wait(seconds)

    def _run(self):
        while not self._stopped.is_set():
            with self._condition:
                while self._pending is None and not self._stopped.is_set():
                    self._condition.wait(1.0)
                payload, self._pending = self._pending, None
            if payload is None:
                continue
            delay = self.send_once(payload)
            if delay:
                with self._condition:
                    if self._pending is None:
                        self._pending = payload  # retry unless a newer state arrived meanwhile
                self._wait(delay)

    def send_once(self, payload):
        """Returns 0 on success, otherwise the seconds to wait before the next attempt."""
        try:
            response = self.post(self.url, payload, self.headers, self.timeout)
            status = response.status_code
        except Exception as error:  # network down, DNS, TLS, timeout ...
            return self._failed(f"Gymora not reachable ({type(error).__name__}): {error}")
        if 200 <= status < 300:
            if self._failures:
                self.log(f"Gymora reachable again after {self._failures} failed attempt(s).")
            self._failures = 0
            self._last_problem = None
            return 0
        detail = ""
        try:
            detail = response.text[:200]
        except Exception:
            pass
        if status == 401:
            return self._failed("Gymora rejected LIVE_FLOOR_INGEST_TOKEN (401). Create a new key for this studio under Zonen & Kameras.", permanent=True)
        if status == 403:
            return self._failed(f"Gymora refused this camera or its devices (403): {detail}. Is the camera enabled and the zone file current?", permanent=True)
        if 400 <= status < 500 and status != 429:
            return self._failed(f"Gymora rejected the data ({status}): {detail}. Download the worker configuration again.", permanent=True)
        return self._failed(f"Gymora answered {status}; retrying.")

    def _failed(self, problem, permanent=False):
        self._failures += 1
        if problem != self._last_problem:
            self.log(problem)
            self._last_problem = problem
        if permanent:
            return self.max_backoff
        return min(self.retry_cap, self.min_backoff * (2 ** min(self._failures - 1, 10)))


class LatestFrameReader:
    """Reads a stream in the background and keeps only the newest frame.

    Inference is slower than most cameras; reading frames one by one would make the shown state lag
    further and further behind. A stream that stops delivering frames is reopened with backoff.
    """

    def __init__(self, open_capture, source, log=print, stale_seconds=5.0, max_backoff=30.0):
        self.open_capture = open_capture
        self.source = source
        self.log = log
        self.stale_seconds = stale_seconds
        self.max_backoff = max_backoff
        self._frame = None
        self._frame_time = 0.0
        self._sequence = 0
        self._lock = threading.Lock()
        self._stopped = threading.Event()
        self._thread = None

    def start(self):
        self._thread = threading.Thread(target=self._run, name="gymora-camera", daemon=True)
        self._thread.start()

    def stop(self, timeout=5.0):
        self._stopped.set()
        if self._thread:
            self._thread.join(timeout)

    def latest(self, after_sequence=0):
        """Returns (sequence, frame) of a frame newer than ``after_sequence``, or (after_sequence, None)."""
        with self._lock:
            if self._frame is None or self._sequence <= after_sequence:
                return after_sequence, None
            return self._sequence, self._frame

    def _run(self):
        backoff = 1.0
        while not self._stopped.is_set():
            capture = None
            try:
                capture = self.open_capture(self.source)
                if not capture.isOpened():
                    raise RuntimeError("stream could not be opened")
                self.log("Camera stream connected.")
                backoff = 1.0
                last_frame = time.monotonic()
                while not self._stopped.is_set():
                    ok, frame = capture.read()
                    now = time.monotonic()
                    if ok and frame is not None:
                        with self._lock:
                            self._frame, self._frame_time = frame, now
                            self._sequence += 1
                        last_frame = now
                    elif now - last_frame > self.stale_seconds:
                        raise RuntimeError(f"no frame for {self.stale_seconds:.0f} s")
                    else:
                        self._stopped.wait(0.05)
            except Exception as error:
                self.log(f"Camera stream problem: {error}. Reconnecting in {backoff:.0f} s.")
            finally:
                if capture is not None:
                    try:
                        capture.release()
                    except Exception:
                        pass
            self._stopped.wait(backoff)
            backoff = min(self.max_backoff, backoff * 2)


def save_snapshot(open_capture, source, path, write_image, attempts=75):
    """Grabs one frame and writes it to ``path`` (JPEG/PNG by extension) for the Gymora zone editor.

    The first frames of an RTSP stream are often grey or half decoded, so a few are skipped.
    Returns (width, height). Raises ConfigError when the camera delivers no frame.
    """
    capture = open_capture(source)
    try:
        if not capture.isOpened():
            raise ConfigError(f"Camera source cannot be opened: {source}")
        frame = None
        for index in range(attempts):
            ok, current = capture.read()
            if ok and current is not None:
                frame = current
                if index >= 5:
                    break
        if frame is None:
            raise ConfigError("The camera delivered no image. Check the RTSP URL, user and password.")
        if not write_image(path, frame):
            raise ConfigError(f"Snapshot cannot be written to {path}.")
        height, width = frame.shape[:2]
        return width, height
    finally:
        capture.release()
