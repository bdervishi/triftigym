"""Voluntary repetition counting and form hints for the Gymora Live Floor worker.

Runs only for sets a member started in the app (consent given there). For that device zone the worker
reads the joint angles of the person standing in it, counts repetitions and notes three hints:

* ``partial_range``: a clear movement that did not reach the full range (not counted as a repetition)
* ``too_fast``: a repetition shorter than ``min_rep_seconds``
* ``uneven``: left and right side differ by more than ``max_side_difference`` degrees

Only the counts leave the machine. Keypoints, angles and images are never sent or stored.
Nothing here needs a camera, a model or the network, so it is fully unit tested.
"""
import math
import threading
import time

# COCO-17 keypoint indices (models.MediaPipePose maps its landmarks to these).
KEYPOINTS = {
    "left_shoulder": 5, "right_shoulder": 6, "left_elbow": 7, "right_elbow": 8,
    "left_wrist": 9, "right_wrist": 10, "left_hip": 11, "right_hip": 12,
    "left_knee": 13, "right_knee": 14, "left_ankle": 15, "right_ankle": 16,
}
JOINTS = {
    "knee": ("hip", "knee", "ankle"),
    "elbow": ("shoulder", "elbow", "wrist"),
}
# flexed: the joint is bent at least this far (degrees) at the turning point; extended: back to at least this.
EXERCISES = {
    "squat": {"joint": "knee", "flexed": 100, "extended": 160},
    "leg_press": {"joint": "knee", "flexed": 95, "extended": 155},
    "bench_press": {"joint": "elbow", "flexed": 90, "extended": 155},
    "shoulder_press": {"joint": "elbow", "flexed": 90, "extended": 155},
    "biceps_curl": {"joint": "elbow", "flexed": 65, "extended": 150},
    "row": {"joint": "elbow", "flexed": 100, "extended": 150},
    "lat_pulldown": {"joint": "elbow", "flexed": 95, "extended": 150},
}
HINTS = ("partial_range", "too_fast", "uneven")


def angle(a, b, c):
    """Angle at b in degrees for three (x, y) points, or None for degenerate input."""
    ab = (a[0] - b[0], a[1] - b[1])
    cb = (c[0] - b[0], c[1] - b[1])
    norm = math.hypot(*ab) * math.hypot(*cb)
    if norm == 0:
        return None
    cos = max(-1.0, min(1.0, (ab[0] * cb[0] + ab[1] * cb[1]) / norm))
    return math.degrees(math.acos(cos))


def joint_angles(keypoints, joint, min_confidence=0.5):
    """(left, right) joint angle from one person's keypoints [[x, y, confidence], ...]; None per unseen side."""
    names = JOINTS[joint]
    result = []
    for side in ("left", "right"):
        points = [keypoints[KEYPOINTS[f"{side}_{name}"]] for name in names]
        if any(len(point) < 3 or point[2] < min_confidence for point in points):
            result.append(None)
        else:
            result.append(angle(*[(point[0], point[1]) for point in points]))
    return tuple(result)


class RepCounter:
    """Counts a repetition each time the joint returns to "extended" after reaching "flexed".

    Works for movements that start extended (squat, bench press) and flexed (shoulder press) alike.
    Angles are smoothed so single noisy frames neither count nor break a repetition.
    """

    def __init__(self, exercise, reps=0, hints=None, min_rep_seconds=1.0, max_side_difference=25.0, smoothing=0.6):
        if exercise not in EXERCISES:
            raise ValueError(f"unknown exercise {exercise}")
        self.spec = EXERCISES[exercise]
        self.reps = int(reps)
        self.hints = {key: int((hints or {}).get(key, 0)) for key in HINTS}
        self.last_hint = None
        self.min_rep_seconds = min_rep_seconds
        self.max_side_difference = max_side_difference
        self.smoothing = smoothing
        self._angle = None
        self._state = None  # "extended", "flexed" or None before the first clear position
        self._moving_since = None
        self._lowest = None
        self._side_difference = 0.0
        self.changed = False

    def _hint(self, key):
        self.hints[key] += 1
        self.last_hint = key

    def update(self, left, right, now):
        """Feeds one frame. Returns "rep", a hint key, or None."""
        sides = [value for value in (left, right) if value is not None]
        if not sides:
            return None
        raw = sum(sides) / len(sides)
        self._angle = raw if self._angle is None else self.smoothing * raw + (1 - self.smoothing) * self._angle
        current = self._angle
        flexed, extended = self.spec["flexed"], self.spec["extended"]
        if self._state == "extended" and current < extended - 10 and self._moving_since is None:
            self._moving_since, self._lowest, self._side_difference = now, current, 0.0
        if self._moving_since is not None or self._state == "flexed":
            self._lowest = current if self._lowest is None else min(self._lowest, current)
            if len(sides) == 2:
                self._side_difference = max(self._side_difference, abs(left - right))
        if current <= flexed:
            if self._state != "flexed" and self._moving_since is None:
                self._moving_since, self._side_difference = now, 0.0
            self._state = "flexed"
            return None
        if current >= extended:
            event = None
            if self._state == "flexed":
                self.reps += 1
                event = "rep"
                if self._moving_since is not None and now - self._moving_since < self.min_rep_seconds:
                    self._hint("too_fast")
                    event = "too_fast"
                if self._side_difference > self.max_side_difference:
                    self._hint("uneven")
                    event = "uneven"
                self.changed = True
            elif self._state == "extended" and self._lowest is not None and self._lowest <= extended - 30:
                self._hint("partial_range")  # clearly moved, but not far enough: no repetition
                event = "partial_range"
                self.changed = True
            self._state = "extended"
            self._moving_since, self._lowest, self._side_difference = None, None, 0.0
            return event
        return None

    def snapshot(self):
        return {"reps": self.reps, "hints": dict(self.hints), "last_hint": self.last_hint}


def foot_point(keypoints, box, min_confidence=0.5):
    """Where the person stands: mean of the visible ankles, else the bottom centre of the box."""
    ankles = [keypoints[KEYPOINTS[name]] for name in ("left_ankle", "right_ankle")]
    seen = [point for point in ankles if len(point) >= 3 and point[2] >= min_confidence]
    if seen:
        return (sum(point[0] for point in seen) / len(seen), sum(point[1] for point in seen) / len(seen))
    x1, _, x2, y2 = box
    return ((x1 + x2) / 2, y2)


def point_in_polygon(point, polygon):
    """Ray casting; polygon in the same coordinates as the point."""
    x, y = point
    inside = False
    for i in range(len(polygon)):
        x1, y1 = polygon[i]
        x2, y2 = polygon[(i + 1) % len(polygon)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def person_in_zone(boxes, polygon, estimate, limit=3, min_confidence=0.5):
    """Keypoints of the largest person whose feet are in the zone, or None.

    boxes: detected people (x1, y1, x2, y2) in pixels; polygon in pixels; estimate(box) -> keypoints or None.
    Only the ``limit`` largest boxes that reach the zone are estimated, largest first, so a set costs at most
    a few pose runs per frame. A person stands in the zone when the bottom centre of their box does (the same
    test as for occupancy) or their visible ankles do (someone seated whose legs reach past the zone).
    """
    xs = [x for x, _ in polygon]
    ys = [y for _, y in polygon]
    near = [box for box in boxes if box[0] <= max(xs) and box[2] >= min(xs) and box[1] <= max(ys) and box[3] >= min(ys)]
    near.sort(key=lambda box: (box[2] - box[0]) * (box[3] - box[1]), reverse=True)
    for box in near[:limit]:
        keypoints = estimate(box)
        if keypoints is None:
            continue
        if point_in_polygon(((box[0] + box[2]) / 2, box[3]), polygon) or point_in_polygon(foot_point(keypoints, box, min_confidence), polygon):
            return keypoints
    return None


class PoseSessions:
    """Active sets of this camera: fetched from Gymora every few seconds, counts sent back when they change.

    Gymora only hands out session id, device and exercise; never who trains.
    """

    def __init__(self, api_url, token, camera_id, get=None, post=None, log=print, interval=3.0, min_confidence=0.5):
        self.min_confidence = min_confidence
        self.url = api_url.rstrip("/") + "/api/live-floor/pose"
        self.headers = {"Authorization": f"Bearer {token}"}
        self.camera_id = camera_id
        self.get = get or _default_get
        self.post = post or _default_post
        self.log = log
        self.interval = interval
        self.counters = {}  # session_id -> (device_id, RepCounter)
        self._lock = threading.Lock()
        self._last_fetch = float("-inf")
        self._last_problem = None
        self._stopped = threading.Event()
        self._thread = None

    def start(self):
        """Background thread: fetch active sets and send changed counts, so the camera loop never waits."""
        def run():
            while not self._stopped.is_set():
                self.refresh()
                self.send(self.pending_updates())
                self._stopped.wait(1.0)
        self._thread = threading.Thread(target=run, name="gymora-pose", daemon=True)
        self._thread.start()

    def stop(self, timeout=5.0):
        self._stopped.set()
        if self._thread:
            self._thread.join(timeout)
        self.send(self.pending_updates())

    def refresh(self, now=None):
        """Synchronises the active sets; keeps counting state of sets that continue."""
        now = time.monotonic() if now is None else now
        if now - self._last_fetch < self.interval:
            return
        self._last_fetch = now
        try:
            response = self.get(self.url, {"camera_id": self.camera_id}, self.headers, 5.0)
            if response.status_code != 200:
                return self._problem(f"Pose sets not available ({response.status_code}).")
            sessions = response.json().get("sessions", [])
        except Exception as error:
            return self._problem(f"Pose sets not reachable ({type(error).__name__}).")
        self._last_problem = None
        with self._lock:
            active = {}
            for item in sessions:
                session_id, exercise = item.get("id"), item.get("exercise")
                if not session_id or exercise not in EXERCISES:
                    continue
                known = self.counters.get(session_id)
                # Counts continue from the stored values, so a worker restart never loses repetitions.
                active[session_id] = known or (item.get("device_id"), RepCounter(exercise, item.get("reps", 0), item.get("hints")))
            self.counters = active

    def active_devices(self):
        with self._lock:
            return {device_id for device_id, _ in self.counters.values()}

    def observe(self, device_id, keypoints, now):
        with self._lock:
            counters = [counter for device, counter in self.counters.values() if device == device_id]
        if not counters or keypoints is None:
            return None
        left, right = joint_angles(keypoints, counters[0].spec["joint"], self.min_confidence)
        return counters[0].update(left, right, now)

    def pending_updates(self):
        """Counts of sets that changed since the last call (absolute values: sending twice is harmless)."""
        with self._lock:
            updates = []
            for session_id, (_, counter) in self.counters.items():
                if counter.changed:
                    counter.changed = False
                    updates.append({"session_id": session_id, **counter.snapshot()})
            return updates

    def send(self, updates):
        if not updates:
            return True
        try:
            response = self.post(self.url, {"camera_id": self.camera_id, "updates": updates}, self.headers, 5.0)
            if 200 <= response.status_code < 300:
                return True
            self._problem(f"Pose counts rejected ({response.status_code}).")
        except Exception as error:
            self._problem(f"Pose counts not sent ({type(error).__name__}).")
        with self._lock:  # keep them for the next attempt
            for update in updates:
                entry = self.counters.get(update["session_id"])
                if entry:
                    entry[1].changed = True
        return False

    def _problem(self, message):
        if message != self._last_problem:
            self.log(message)
            self._last_problem = message


def _default_get(url, params, headers, timeout):
    import requests

    return requests.get(url, params=params, headers=headers, timeout=timeout)


def _default_post(url, json_body, headers, timeout):
    import requests

    return requests.post(url, json=json_body, headers=headers, timeout=timeout)
