"""Run with: python -m unittest test_pose  (no camera, model or network needed)."""
import unittest

from pose import EXERCISES, PoseSessions, RepCounter, angle, joint_angles, person_in_zone


def feed(counter, angles, start=0.0, step=0.2, right_offset=0.0):
    events = []
    for index, value in enumerate(angles):
        left = None if value is None else value - right_offset / 2
        right = None if value is None else value + right_offset / 2
        event = counter.update(left, right, start + index * step)
        if event:
            events.append(event)
    return events


def squat(depth=80, frames=6):
    down = [170 - (170 - depth) * i / frames for i in range(frames + 1)]
    return down + [depth] * 2 + list(reversed(down))


class AngleTest(unittest.TestCase):
    def test_angle_and_keypoints(self):
        self.assertAlmostEqual(angle((0, 1), (0, 0), (1, 0)), 90)
        self.assertAlmostEqual(angle((0, 1), (0, 0), (0, -1)), 180)
        self.assertIsNone(angle((0, 0), (0, 0), (1, 0)))
        keypoints = [[0, 0, 0.0]] * 17
        keypoints[11], keypoints[13], keypoints[15] = [0, 0, 0.9], [0, 10, 0.9], [10, 10, 0.9]  # left hip, knee, ankle
        left, right = joint_angles(keypoints, "knee")
        self.assertAlmostEqual(left, 90)
        self.assertIsNone(right)  # right side not visible


class RepCounterTest(unittest.TestCase):
    def test_counts_full_squats(self):
        counter = RepCounter("squat")
        events = feed(counter, [170] * 3 + squat() + squat() + squat() + [170] * 2, step=0.25)
        self.assertEqual(counter.reps, 3)
        self.assertEqual(events, ["rep", "rep", "rep"])
        self.assertEqual(counter.hints, {"partial_range": 0, "too_fast": 0, "uneven": 0})

    def test_half_squat_is_a_hint_not_a_rep(self):
        counter = RepCounter("squat")
        events = feed(counter, [170] * 3 + squat(depth=120) + [170] * 2, step=0.25)
        self.assertEqual(counter.reps, 0)
        self.assertEqual(events, ["partial_range"])
        self.assertEqual(counter.last_hint, "partial_range")

    def test_small_wobbles_are_ignored(self):
        counter = RepCounter("squat")
        self.assertEqual(feed(counter, [170, 165, 158, 162, 168, 171, 166, 170]), [])
        self.assertEqual(counter.reps, 0)

    def test_fast_and_uneven_reps_are_flagged(self):
        fast = RepCounter("squat")
        feed(fast, [170] * 3 + squat(frames=3) + [170], step=0.1)
        self.assertEqual((fast.reps, fast.hints["too_fast"]), (1, 1))
        uneven = RepCounter("bench_press")
        feed(uneven, [165] * 3 + [130, 100, 80, 80, 100, 130, 165, 165], step=0.3, right_offset=35)
        self.assertEqual((uneven.reps, uneven.hints["uneven"]), (1, 1))

    def test_presses_that_start_flexed_count_each_extension(self):
        counter = RepCounter("shoulder_press")
        press = [80, 80, 110, 140, 165, 165, 140, 110, 80, 80]
        feed(counter, press * 2 + [80, 80, 110, 140, 165, 165], step=0.3)
        self.assertEqual(counter.reps, 3)

    def test_noise_and_missing_sides(self):
        counter = RepCounter("biceps_curl", reps=4, hints={"too_fast": 2})
        feed(counter, [160, None, 160, 120, 80, 50, 45, 50, 90, 130, 160, 160], step=0.3)
        self.assertEqual(counter.reps, 5)  # continues from the stored count
        self.assertEqual(counter.hints["too_fast"], 2)
        self.assertIsNone(counter.update(None, None, 99))
        with self.assertRaises(ValueError):
            RepCounter("deadlift")

    def test_every_exercise_has_a_sensible_range(self):
        for name, spec in EXERCISES.items():
            self.assertGreater(spec["extended"] - spec["flexed"], 40, name)


class ZoneTest(unittest.TestCase):
    def test_picks_the_largest_person_standing_in_the_zone(self):
        zone = [(100, 100), (300, 100), (300, 300), (100, 300)]
        def person(x1, y1, x2, y2, ankles=None):
            keypoints = [[0, 0, 0.0]] * 17
            if ankles:
                keypoints = list(keypoints)
                keypoints[15] = keypoints[16] = [ankles[0], ankles[1], 0.9]
            return ((x1, y1, x2, y2), keypoints)
        outside = person(400, 0, 500, 290)
        small = person(150, 200, 180, 250)
        large = person(120, 0, 280, 400, ankles=(200, 280))  # box ends below the zone, feet inside
        self.assertIs(person_in_zone([outside, small, large], zone), large[1])
        self.assertIs(person_in_zone([outside, small], zone), small[1])
        self.assertIsNone(person_in_zone([outside], zone))


class Response:
    def __init__(self, status, body=None):
        self.status_code = status
        self.body = body or {}

    def json(self):
        return self.body


class PoseSessionsTest(unittest.TestCase):
    def make(self, answers):
        posts, logs = [], []
        def get(url, params, headers, timeout):
            self.assertEqual(params, {"camera_id": "cam"})
            item = answers.pop(0)
            if isinstance(item, Exception):
                raise item
            return item
        def post(url, body, headers, timeout):
            posts.append(body)
            return Response(200)
        return PoseSessions("https://gymora.example/", "secret", "cam", get=get, post=post, log=logs.append), posts, logs

    def test_counts_go_back_only_for_changed_sets(self):
        sessions, posts, _ = self.make([Response(200, {"sessions": [{"id": "s1", "device_id": "d1", "exercise": "squat", "reps": 2}]})])
        sessions.refresh(now=0)
        self.assertEqual(sessions.active_devices(), {"d1"})
        keypoints = lambda knee: [[0, 0, 0.0]] * 11 + [[0, 0, 0.9], [0, 0, 0.9]] + [[0, 10, 0.9], [0, 10, 0.9]] + [knee, knee]
        # knee angle via ankle position: straight leg (180) then bent (90) then straight again
        for t, ankle in enumerate([[0, 20, 0.9]] * 3 + [[10, 10, 0.9]] * 4 + [[0, 20, 0.9]] * 4):
            sessions.observe("d1", keypoints(ankle), t * 0.5)
        sessions.observe("other-device", keypoints([0, 20, 0.9]), 9)
        updates = sessions.pending_updates()
        self.assertEqual(updates, [{"session_id": "s1", "reps": 3, "hints": {"partial_range": 0, "too_fast": 0, "uneven": 0}, "last_hint": None}])
        self.assertEqual(sessions.pending_updates(), [])
        self.assertTrue(sessions.send(updates))
        self.assertEqual(posts[0]["camera_id"], "cam")

    def test_ended_sets_disappear_and_outages_keep_state(self):
        sessions, _, logs = self.make([
            Response(200, {"sessions": [{"id": "s1", "device_id": "d1", "exercise": "row"}, {"id": "bad", "device_id": "d2", "exercise": "deadlift"}]}),
            ConnectionError("down"),
            Response(200, {"sessions": []}),
        ])
        sessions.refresh(now=0)
        self.assertEqual(sessions.active_devices(), {"d1"})
        sessions.refresh(now=1)  # too early: no request
        sessions.refresh(now=5)
        self.assertEqual(sessions.active_devices(), {"d1"})  # outage: keep counting
        self.assertEqual(len(logs), 1)
        sessions.refresh(now=10)
        self.assertEqual(sessions.active_devices(), set())


if __name__ == "__main__":
    unittest.main()
