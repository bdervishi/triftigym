"""Run with: python -m unittest test_occupancy  (no camera, model or network needed)."""
import json
import os
import tempfile
import threading
import time
import unittest
from unittest import mock

from occupancy import ConfigError, LatestFrameReader, Publisher, ZoneTracker, load_zones, save_snapshot, standing_point

DEVICE = "00000000-0000-4000-8000-000000000002"
CAMERA = "00000000-0000-4000-8000-000000000001"


class Response:
    def __init__(self, status, text=""):
        self.status_code = status
        self.text = text


class StandingPointTest(unittest.TestCase):
    def test_bottom_centre_of_the_box(self):
        self.assertEqual(standing_point((100, 50, 300, 360), 1000, 720), (0.2, 0.5))

    def test_cut_off_feet_stay_inside_the_picture(self):
        for bottom in (712, 720, 731):  # just before, at and beyond the lower edge
            self.assertEqual(standing_point((100, 50, 300, bottom), 1000, 720), (0.2, 0.96))
        self.assertEqual(standing_point((-300, 50, 100, 360), 1000, 720)[0], 0)


class ZoneTrackerTest(unittest.TestCase):
    def test_occupied_clearing_available(self):
        zones = ZoneTracker([DEVICE], grace_seconds=10, leave_seconds=3, enter_seconds=0)
        zones.update({DEVICE: True}, 0)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "occupied")
        since = zones.states[DEVICE]["occupied_since"]
        zones.update({DEVICE: False}, 1)  # a missed detection does not flicker
        self.assertEqual(zones.states[DEVICE]["occupancy"], "occupied")
        zones.update({DEVICE: False}, 4)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "clearing")
        zones.update({DEVICE: True}, 5)  # back on the machine: same session continues
        self.assertEqual(zones.states[DEVICE]["occupied_since"], since)
        zones.update({DEVICE: False}, 9)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "clearing")
        zones.update({DEVICE: False}, 18)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "available")
        self.assertEqual(zones.observations(0.35), [{"device_id": DEVICE, "occupancy": "available", "occupied_since": None}])

    def test_sends_what_the_server_test_accepts(self):
        """payload.example.json is also posted to the real route in tests/camera-keys.test.ts."""
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "payload.example.json"), encoding="utf-8") as file:
            example = json.load(file)
        free, used, leaving = (item["device_id"] for item in example["observations"])
        zones = ZoneTracker([free, used, leaving], leave_seconds=3, enter_seconds=0)
        with mock.patch("occupancy.now_iso", return_value="2026-12-22T18:00:00Z"):
            zones.update({used: True, leaving: True}, 0)
        zones.update({used: True}, 4)
        self.assertEqual({"camera_id": CAMERA, "observations": zones.observations(0.35)}, example)

    def test_untouched_device_stays_available(self):
        zones = ZoneTracker([DEVICE])
        zones.update({}, 100)
        self.assertEqual(zones.observations(0.35)[0]["occupancy"], "available")

    def test_walking_past_does_not_occupy(self):
        zones = ZoneTracker([DEVICE], enter_seconds=3)
        state = zones.states[DEVICE]
        for now in (0, 0.5, 1):  # walks through the zone
            zones.update({DEVICE: True}, now)
        zones.update({DEVICE: False}, 1.5)
        for now in (6, 6.5):  # and back a little later: the two passes do not add up
            zones.update({DEVICE: True}, now)
        self.assertEqual(state["occupancy"], "available")
        self.assertIsNone(state["occupied_since"])

    def test_staying_occupies_despite_a_missed_frame(self):
        zones = ZoneTracker([DEVICE], enter_seconds=3)
        for now, seen in ((0, True), (1, True), (1.4, False), (1.8, True), (2.8, True)):
            zones.update({DEVICE: seen}, now)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "available")
        zones.update({DEVICE: True}, 3)
        self.assertEqual(zones.states[DEVICE]["occupancy"], "occupied")
        self.assertIsNotNone(zones.states[DEVICE]["occupied_since"])


class SnapshotFrame:
    shape = (720, 1280, 3)


class SnapshotCapture:
    def __init__(self, frames, opened=True):
        self.frames = list(frames)
        self.opened = opened
        self.released = False

    def isOpened(self):
        return self.opened

    def read(self):
        if not self.frames:
            return False, None
        frame = self.frames.pop(0)
        return frame is not None, frame

    def release(self):
        self.released = True


class SnapshotTest(unittest.TestCase):
    def test_skips_first_frames_and_writes_one(self):
        capture = SnapshotCapture([None, None] + [SnapshotFrame()] * 10)
        written = []
        size = save_snapshot(lambda source: capture, "rtsp://cam", "kamera.jpg", lambda path, frame: written.append(path) or True)
        self.assertEqual(size, (1280, 720))
        self.assertEqual(written, ["kamera.jpg"])
        self.assertTrue(capture.released)
        self.assertEqual(len(capture.frames), 6)  # stopped after six of twelve reads

    def test_no_image_is_a_clear_error(self):
        capture = SnapshotCapture([None] * 3)
        with self.assertRaises(ConfigError):
            save_snapshot(lambda source: capture, "rtsp://cam", "kamera.jpg", lambda path, frame: True, attempts=3)
        self.assertTrue(capture.released)
        with self.assertRaises(ConfigError):
            save_snapshot(lambda source: SnapshotCapture([], opened=False), "rtsp://cam", "kamera.jpg", lambda path, frame: True)


class PublisherTest(unittest.TestCase):
    def make(self, responses):
        calls, logs = [], []

        def post(url, body, headers, timeout):
            calls.append((url, body, headers))
            item = responses.pop(0)
            if isinstance(item, Exception):
                raise item
            return item

        return Publisher("https://gymora.example/", "secret", post=post, log=logs.append, min_backoff=2, max_backoff=60), calls, logs

    def test_network_errors_back_off_and_recover(self):
        publisher, calls, logs = self.make([ConnectionError("down"), ConnectionError("down"), ConnectionError("down"), Response(200)])
        self.assertEqual(publisher.send_once({"a": 1}), 2)
        self.assertEqual(publisher.send_once({"a": 1}), 4)
        self.assertEqual(publisher.send_once({"a": 1}), 8)
        self.assertEqual(publisher.send_once({"a": 1}), 0)
        self.assertIn("reachable again", logs[-1])
        for _ in range(8):
            publisher._failed("still down")
        self.assertEqual(publisher._failed("still down"), 15, "retries stay frequent during long outages")
        self.assertEqual(calls[0][0], "https://gymora.example/api/live-floor")
        self.assertEqual(calls[0][2], {"Authorization": "Bearer secret"})
        self.assertEqual(len([line for line in logs if "not reachable" in line]), 1, "the same problem is logged once")

    def test_server_errors_retry_and_rejections_wait_long(self):
        publisher, _, logs = self.make([Response(503), Response(401), Response(403, "camera_not_enabled"), Response(400, "invalid_payload")])
        self.assertEqual(publisher.send_once({}), 2)
        self.assertEqual(publisher.send_once({}), 60)
        self.assertEqual(publisher.send_once({}), 60)
        self.assertEqual(publisher.send_once({}), 60)
        self.assertTrue(any("TOKEN" in line for line in logs))
        self.assertTrue(any("camera_not_enabled" in line for line in logs))

    def test_background_thread_sends_only_newest_state_and_survives_errors(self):
        sent, gate = [], threading.Event()
        attempts = {"n": 0}

        def post(url, body, headers, timeout):
            attempts["n"] += 1
            if attempts["n"] == 1:
                gate.wait(2)
                raise TimeoutError("slow network")
            sent.append(body)
            return Response(200)

        publisher = Publisher("https://gymora.example", "t", post=post, log=lambda _: None, min_backoff=0.01, max_backoff=0.05)
        publisher.start()
        publisher.submit({"v": 1})
        time.sleep(0.05)
        publisher.submit({"v": 2})
        publisher.submit({"v": 3})
        gate.set()
        deadline = time.time() + 2
        while not sent and time.time() < deadline:
            time.sleep(0.01)
        publisher.stop()
        self.assertEqual(sent, [{"v": 3}])


class FakeCapture:
    def __init__(self, frames):
        self.frames = list(frames)

    def isOpened(self):
        return True

    def read(self):
        if self.frames:
            return True, self.frames.pop(0)
        return False, None

    def release(self):
        pass


class LatestFrameReaderTest(unittest.TestCase):
    def test_reconnects_stalled_stream_and_returns_newest_frame(self):
        opened = []

        def open_capture(source):
            opened.append(source)
            return FakeCapture([f"frame-{len(opened)}-a", f"frame-{len(opened)}-b"])

        reader = LatestFrameReader(open_capture, "rtsp://cam", log=lambda _: None, stale_seconds=0.1, max_backoff=0.1)
        reader._stopped.wait = lambda seconds: time.sleep(min(seconds, 0.05)) or reader._stopped.is_set()
        reader.start()
        deadline = time.time() + 3
        while len(opened) < 2 and time.time() < deadline:
            time.sleep(0.02)
        reader.stop()
        self.assertGreaterEqual(len(opened), 2, "stalled stream must be reopened")
        sequence, frame = reader.latest(0)
        self.assertTrue(frame.endswith("-b"))
        self.assertEqual(reader.latest(sequence), (sequence, None), "the same frame is not handed out twice")


class LoadZonesTest(unittest.TestCase):
    def write(self, config):
        handle = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(config, handle)
        handle.close()
        self.addCleanup(os.unlink, handle.name)
        return handle.name

    def test_valid_file(self):
        camera, devices = load_zones(self.write({"camera_id": CAMERA, "devices": [{"device_id": DEVICE, "name": "Laufband", "polygon": [[0, 0], [1, 0], [1, 1]]}]}))
        self.assertEqual(camera, CAMERA)
        self.assertEqual(len(devices), 1)

    def test_invalid_files(self):
        polygon = [[0, 0], [1, 0], [1, 1]]
        for config in [
            {"camera_id": "nope", "devices": [{"device_id": DEVICE, "polygon": polygon}]},
            {"camera_id": CAMERA, "devices": []},
            {"camera_id": CAMERA, "devices": [{"device_id": DEVICE, "polygon": polygon}, {"device_id": DEVICE, "polygon": polygon}]},
            {"camera_id": CAMERA, "devices": [{"device_id": DEVICE, "polygon": [[0, 0], [1, 1]]}]},
            {"camera_id": CAMERA, "devices": [{"device_id": DEVICE, "polygon": [[0, 0], [640, 0], [640, 480]]}]},
        ]:
            with self.assertRaises(ConfigError):
                load_zones(self.write(config))


if __name__ == "__main__":
    unittest.main()
