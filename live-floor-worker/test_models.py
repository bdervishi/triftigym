"""Run with: python -m unittest test_models  (no model files, camera or network needed)."""
import os
import tempfile
import unittest
from types import SimpleNamespace

import numpy as np

import models
from models import MediaPipePose, ModelError, YoloxDetector, resolve_model


class FakeSession:
    """Stands in for an ONNX Runtime session of a YOLOX model with a 64x64 input."""

    def __init__(self, rows):
        self.rows = rows
        self.blob = None

    def get_inputs(self):
        return [SimpleNamespace(name="images", shape=[1, 3, 64, 64])]

    def run(self, _outputs, feed):
        self.blob = feed["images"]
        output = np.zeros((1, 64 + 16 + 4, 85), np.float32)  # 8x8 + 4x4 + 2x2 anchors
        output[0, :, 2:4] = -5.0
        for index, (dx, dy, log_w, log_h, objectness, person) in self.rows.items():
            output[0, index, :6] = (dx, dy, log_w, log_h, objectness, person)
        return [output]


class YoloxDetectorTest(unittest.TestCase):
    def test_decodes_boxes_back_to_frame_pixels(self):
        # anchor 9 = stride 8, grid (1, 1); centre (1 + 0.5) * 8 = 12, size exp(log 2) * 8 = 16 in model pixels
        session = FakeSession({9: (0.5, 0.5, np.log(2), np.log(2), 0.9, 0.8), 20: (0, 0, 0, 0, 0.5, 0.5)})
        detector = YoloxDetector(None, session=session)
        frame = np.zeros((64, 128, 3), np.uint8)  # scaled by 0.5 into the 64x64 input
        boxes, scores = detector(frame, confidence=0.35)
        self.assertEqual(len(boxes), 1)  # 0.5 x 0.5 = 0.25 is below the threshold
        np.testing.assert_allclose(boxes[0], [8, 8, 40, 40], atol=1e-4)
        self.assertAlmostEqual(float(scores[0]), 0.72, places=5)
        self.assertEqual(session.blob.shape, (1, 3, 64, 64))
        self.assertTrue((session.blob[0, :, 40:, :] == 114).all())  # letterbox padding below the image

    def test_overlapping_boxes_are_merged_and_empty_frames_work(self):
        session = FakeSession({9: (0.5, 0.5, np.log(2), np.log(2), 0.9, 0.9), 10: (-0.4, 0.5, np.log(2), np.log(2), 0.9, 0.8)})
        detector = YoloxDetector(None, session=session)
        boxes, _ = detector(np.zeros((64, 64, 3), np.uint8))
        self.assertEqual(len(boxes), 1)
        empty = YoloxDetector(None, session=FakeSession({}))
        boxes, scores = empty(np.zeros((64, 64, 3), np.uint8))
        self.assertEqual((boxes.shape, scores.shape), ((0, 4), (0,)))


class ResolveModelTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.original = dict(models.YOLOX_MODELS)
        self.addCleanup(lambda: (models.YOLOX_MODELS.clear(), models.YOLOX_MODELS.update(self.original)))
        content = b"weights"
        models.YOLOX_MODELS["test.onnx"] = models.hashlib.sha256(content).hexdigest()
        self.downloads = []

        def fetch(url, path, content=content):
            self.downloads.append(url)
            with open(path, "wb") as handle:
                handle.write(self.payload if hasattr(self, "payload") else content)

        self.fetch = fetch

    def test_downloads_once_and_reuses_the_checked_file(self):
        path = resolve_model("test.onnx", self.directory.name, self.fetch)
        self.assertEqual(path, os.path.join(self.directory.name, "test.onnx"))
        self.assertEqual(resolve_model("test.onnx", self.directory.name, self.fetch), path)
        self.assertEqual(self.downloads, [models.YOLOX_RELEASE + "test.onnx"])

    def test_wrong_checksum_is_rejected_and_nothing_is_kept(self):
        self.payload = b"tampered"
        with self.assertRaises(ModelError):
            resolve_model("test.onnx", self.directory.name, self.fetch)
        self.assertEqual(os.listdir(self.directory.name), [])

    def test_local_files_and_unknown_names(self):
        local = os.path.join(self.directory.name, "own.onnx")
        open(local, "wb").close()
        self.assertEqual(resolve_model(local, self.directory.name, self.fetch), local)
        with self.assertRaises(ModelError):
            resolve_model("yolo11n.pt", self.directory.name, self.fetch)
        self.assertEqual(self.downloads, [])


class FakePose:
    def __init__(self, landmarks):
        self.landmarks = landmarks
        self.shapes = []

    def process(self, image):
        self.shapes.append(image.shape)
        if self.landmarks is None:
            return SimpleNamespace(pose_landmarks=None)
        return SimpleNamespace(pose_landmarks=SimpleNamespace(landmark=self.landmarks))


class MediaPipePoseTest(unittest.TestCase):
    def test_maps_landmarks_of_the_crop_to_coco_keypoints_in_the_frame(self):
        landmarks = [SimpleNamespace(x=0.5, y=0.5, visibility=0.1) for _ in range(33)]
        landmarks[25] = SimpleNamespace(x=0.25, y=0.75, visibility=0.9)  # left knee
        fake = FakePose(landmarks)
        pose = MediaPipePose(margin=0.25, pose=fake)
        # box 40x80 at the left frame edge: crop is 60x120 from x=-10, padded instead of clipped
        keypoints = pose(np.zeros((200, 200, 3), np.uint8), (0, 50, 40, 130))
        self.assertEqual(fake.shapes, [(120, 60, 3)])
        self.assertEqual(len(keypoints), 17)
        self.assertEqual(keypoints[13], [-10 + 0.25 * 60, 30 + 0.75 * 120, 0.9])
        self.assertEqual(keypoints[5][2], 0.1)

    def test_no_person_found(self):
        pose = MediaPipePose(pose=FakePose(None))
        self.assertIsNone(pose(np.zeros((100, 100, 3), np.uint8), (10, 10, 50, 90)))
        self.assertIsNone(pose(np.zeros((100, 100, 3), np.uint8), (10, 10, 10, 90)))


if __name__ == "__main__":
    unittest.main()
