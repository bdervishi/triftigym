"""Detection and pose models of the Gymora Live Floor worker, both under permissive licences.

* People: YOLOX (Megvii, Apache-2.0) as ONNX, run with ONNX Runtime (MIT).
* Joints for repetition counting: MediaPipe Pose (Google, Apache-2.0) on the crop of one person.

Models run on this machine only; frames never leave it.
"""
import hashlib
import os
import tempfile
import urllib.request

YOLOX_RELEASE = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/"
# Official YOLOX release files and their SHA-256; anything else must be given as a local path.
YOLOX_MODELS = {
    "yolox_s.onnx": "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063",
    "yolox_tiny.onnx": "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7",
    "yolox_nano.onnx": "c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d",
}
DEFAULT_MODEL_DIR = os.path.join(os.path.expanduser("~"), ".cache", "gymora")
# BlazePose landmark index -> COCO-17 index used by pose.py.
MEDIAPIPE_TO_COCO = {0: 0, 2: 1, 5: 2, 7: 3, 8: 4, 11: 5, 12: 6, 13: 7, 14: 8, 15: 9, 16: 10,
                     23: 11, 24: 12, 25: 13, 26: 14, 27: 15, 28: 16}
# MediaPipe "visibility" is stricter than YOLO keypoint confidence; 0.3 keeps the same joint accuracy.
POSE_MIN_VISIBILITY = 0.3


class ModelError(Exception):
    pass


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_model(name, model_dir=None, fetch=None):
    """Local path of a detector model: an existing file, or an official YOLOX file downloaded once and checked."""
    if os.path.isfile(name):
        return name
    if name not in YOLOX_MODELS:
        raise ModelError(f"Model {name!r} not found. Use a local .onnx path or one of: {', '.join(YOLOX_MODELS)}.")
    model_dir = model_dir or os.getenv("GYMORA_MODEL_DIR") or DEFAULT_MODEL_DIR
    path = os.path.join(model_dir, name)
    expected = YOLOX_MODELS[name]
    if os.path.isfile(path) and _sha256(path) == expected:
        return path
    os.makedirs(model_dir, exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=model_dir, suffix=".part")
    os.close(handle)
    try:
        (fetch or urllib.request.urlretrieve)(YOLOX_RELEASE + name, temporary)
        actual = _sha256(temporary)
        if actual != expected:
            raise ModelError(f"Download of {name} has checksum {actual}, expected {expected}; file discarded.")
        os.chmod(temporary, 0o644)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.remove(temporary)
    return path


class YoloxDetector:
    """People in a BGR frame as (boxes [[x1, y1, x2, y2]], scores), decoded like the official YOLOX demo."""

    def __init__(self, path, threads=None, session=None):
        import numpy as np

        if session is None:
            import onnxruntime as ort

            options = ort.SessionOptions()
            if threads:
                options.intra_op_num_threads = threads
            session = ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
        self.np = np
        self.session = session
        self.input = session.get_inputs()[0]
        self.size = (int(self.input.shape[2]), int(self.input.shape[3]))
        grids, strides = [], []
        for stride in (8, 16, 32):
            rows, cols = self.size[0] // stride, self.size[1] // stride
            xs, ys = np.meshgrid(np.arange(cols), np.arange(rows))
            grids.append(np.stack((xs, ys), 2).reshape(-1, 2))
            strides.append(np.full((rows * cols, 1), stride))
        self.grids = np.concatenate(grids).astype(np.float32)
        self.strides = np.concatenate(strides).astype(np.float32)

    def __call__(self, frame, confidence=0.35, nms=0.65):
        import cv2

        np = self.np
        height, width = self.size
        ratio = min(height / frame.shape[0], width / frame.shape[1])
        resized = cv2.resize(frame, (int(frame.shape[1] * ratio), int(frame.shape[0] * ratio)), interpolation=cv2.INTER_LINEAR)
        padded = np.full((height, width, 3), 114, dtype=np.uint8)
        padded[: resized.shape[0], : resized.shape[1]] = resized
        output = self.session.run(None, {self.input.name: padded.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        centres = (output[:, :2] + self.grids) * self.strides
        sizes = np.exp(np.minimum(output[:, 2:4], 10.0)) * self.strides
        scores = output[:, 4] * output[:, 5]  # objectness x class 0 (person)
        keep = scores >= confidence
        centres, sizes, scores = centres[keep], sizes[keep], scores[keep]
        if len(scores) == 0:
            return np.zeros((0, 4), np.float32), np.zeros(0, np.float32)
        boxes = np.concatenate([centres - sizes / 2, centres + sizes / 2], 1) / ratio
        rects = [[float(b[0]), float(b[1]), float(b[2] - b[0]), float(b[3] - b[1])] for b in boxes]
        kept = np.array(cv2.dnn.NMSBoxes(rects, scores.tolist(), confidence, nms), dtype=int).reshape(-1)
        return boxes[kept].astype(np.float32), scores[kept].astype(np.float32)


class MediaPipePose:
    """COCO-17 keypoints [[x, y, visibility], ...] in frame pixels for the person in one box, or None."""

    def __init__(self, margin=0.2, pose=None):
        if pose is None:
            import mediapipe as mp

            pose = mp.solutions.pose.Pose(static_image_mode=True, model_complexity=1, min_detection_confidence=0.1)
        self.pose = pose
        self.margin = margin

    def __call__(self, frame, box):
        import cv2

        height, width = frame.shape[:2]
        x1, y1, x2, y2 = box
        margin_x, margin_y = (x2 - x1) * self.margin, (y2 - y1) * self.margin
        x1, y1 = int(x1 - margin_x), int(y1 - margin_y)
        x2, y2 = int(x2 + margin_x), int(y2 + margin_y)
        if x2 <= x1 or y2 <= y1:
            return None
        # Pad instead of clipping at the frame edge, so the person stays centred in the crop.
        pad_left, pad_top = max(0, -x1), max(0, -y1)
        padded = cv2.copyMakeBorder(frame, pad_top, max(0, y2 - height), pad_left, max(0, x2 - width),
                                    cv2.BORDER_CONSTANT, value=(114, 114, 114))
        crop = padded[y1 + pad_top:y2 + pad_top, x1 + pad_left:x2 + pad_left]
        result = self.pose.process(cv2.cvtColor(crop, cv2.COLOR_BGR2RGB))
        if not result.pose_landmarks:
            return None
        landmarks = result.pose_landmarks.landmark
        keypoints = [[0.0, 0.0, 0.0] for _ in range(17)]
        for source, target in MEDIAPIPE_TO_COCO.items():
            point = landmarks[source]
            keypoints[target] = [x1 + point.x * crop.shape[1], y1 + point.y * crop.shape[0], float(point.visibility)]
        return keypoints
