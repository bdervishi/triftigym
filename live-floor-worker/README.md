# Gymora Live Floor worker

The worker uses YOLOX person detection (ONNX Runtime) and Supervision ByteTrack to estimate whether a person is inside each configured equipment polygon. It posts only device ID, occupancy, and confidence to Gymora. It never uploads frames or tracking IDs. A camera heartbeat older than 20 seconds is displayed as offline. Run one worker process and one zone file per camera source; each process can monitor several device polygons from its own camera.

## Setup

1. Apply `supabase/migrations/0012_live_floor.sql` (already applied in this environment per operator confirmation).
2. In Gymora open **Zonen & Kameras** (`/gym/zones`, admins `/admin/zones`; migration `0018_live_floor_zones.sql` adds the limit per device) and add one camera per stream.
3. In **Zonen & Kameras** under **Kamera-Schlüssel** create a key for the studio (migration `0031_camera_worker_keys.sql`) and set it as `LIVE_FLOOR_INGEST_TOKEN` on the worker. It is shown once and only works for cameras of that studio. The older shared token (the same `LIVE_FLOOR_INGEST_TOKEN` on server and worker) keeps working for a studio until its own key has been used once. Set `SUPABASE_SERVICE_ROLE_KEY` only on the server.
4. Install dependencies in an isolated Python 3.11 or 3.12 environment: `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && pip install --no-deps mediapipe==0.10.21`. The detector model is downloaded from the YOLOX GitHub release on first start and checked against its SHA-256 (`GYMORA_MODEL_DIR`, default `~/.cache/gymora`); the Docker image already contains it.
5. Take a still image from the camera's point of view and draw the zones on it:

   ```sh
   CAMERA_RTSP_URL="rtsp://camera-address/stream" python worker.py --snapshot kamera.jpg
   ```

   Load `kamera.jpg` in the zone editor (it stays in the browser, nothing is uploaded), outline each device with the rectangle or polygon tool, give it a name, a category and optionally a maximum duration, and save. Outline the floor area where a person stands or sits while training: the worker counts a device as occupied when the feet of a person are inside its zone. Where the lower picture edge cuts off the feet, draw the zone down to that edge. Then download the **Worker-Konfiguration** of that camera (`gymora-zones-<camera>.json`). Keep RTSP credentials out of source files.
6. Run from this directory:

```sh
export GYMORA_API_URL="https://your-gymora-domain"
export LIVE_FLOOR_INGEST_TOKEN="gymcam_..."   # key of this studio
export CAMERA_RTSP_URL="rtsp://camera-address/stream"
python worker.py --zones gymora-zones-<camera>.json
```

If a device stays free although somebody uses it, run `python zone_check.py --zones gymora-zones-<camera>.json` and stand in a zone. It says in German what is wrong (feet outside the zone or cut off, picture turned, too dark) and saves `pruefung.jpg` with the zones, the detected people and the point that counts. Nothing is sent; delete the image afterwards.

For a local file, pass `--source ./sample.mp4`. It loops the file as a test feed. On Gymora pages use `/admin/live-floor`, `/gym/live-floor`, and `/member/live-floor`. The entrance screen for a TV is `/gym/display` (device states only, no images).

## Multiple cameras on one edge host

Copy `compose.example.yaml` to `compose.yaml`, create `zones/cardio.json` and `zones/strength.json` from each camera's downloaded worker configuration, then set `GYMORA_API_URL`, `LIVE_FLOOR_INGEST_TOKEN`, `CAMERA_CARDIO_RTSP_URL`, and `CAMERA_STRENGTH_RTSP_URL` in the host environment (or a protected, untracked `.env`). Start both independent workers with `docker compose -f compose.yaml up -d --build`. Each camera has its own stream, camera ID, heartbeat, and device zones; the models are part of the image.

## Repetition counting (voluntary)

With migration `0019_pose_sessions.sql`, members can start a set in the app (after explicit consent). Every 3 seconds the worker asks Gymora which sets run on its camera (`/api/live-floor/pose`: session ID, device, exercise; never who trains). Only while a set runs, it loads MediaPipe Pose, takes the largest person standing in that device zone (bottom of the person's box or visible ankles inside it), estimates the joints on the crop of that person only, computes knee or elbow angles and counts a repetition each time the joint returns to "extended" after reaching "flexed". Hints: `partial_range` (clear movement without full range, not counted), `too_fast` (under 1 s), `uneven` (sides differ by more than 25 degrees). Only the counts are sent back. Thresholds are in `pose.py` (`EXERCISES`) and must be checked per camera angle: seen from behind and above, a bent knee looks straighter than it is. In a first real test from that angle only 1 of 11 deep squats was counted (the others were reported as `partial_range`); 3D joint estimates did not help. Prefer a side view for counting. Disable on a camera with `--no-pose`. Tests: `python -m unittest test_pose`.

## Reliability

- Network errors, timeouts and server errors never stop the worker. It keeps analysing and sends the newest state in the background, retrying every 2, 4, 8 and at most 15 seconds. A rejected token (401), a disabled camera (403) or an outdated zone file (400) is logged once and retried every 60 seconds.
- Only the newest camera frame is analysed (`--max-fps`, default 5), so the shown state does not lag behind a slow CPU. A stalled RTSP stream is reopened automatically. `--model yolox_tiny.onnx` needs about a third of the CPU time (see Models).
- While no fresh frame is analysed, nothing is sent, so Gymora shows the camera as offline after 20 seconds instead of an outdated state.
- `GYMORA_API_URL` must use `https://` (only `http://localhost` is allowed for local tests), so the ingest token is never sent unencrypted.
- The zone file is checked at start (UUIDs, no duplicate devices, normalised points). Download it again after changing zones in Gymora.
- `SIGTERM` (e.g. `docker compose down`) stops the worker cleanly.

Logic tests without camera, model or network: `python -m unittest test_occupancy test_pose test_models test_zone_check`.

## Important behavior

- Detection class is person (COCO class 0); zone polygons identify individual machines.
- A person who stays in a zone for `--enter-seconds` (default 3) marks it occupied; somebody walking past does not. Short detection gaps up to `--leave-seconds` (default 3) are ignored. After that the device is `clearing` for `--grace-seconds` (default 12), then `available`. If the person comes back while it is clearing, the session continues.
- `confidence` is the configured detector threshold, not a calibrated per-zone occupancy probability.
- Validate camera angle, occlusion, and polygon placement at each site before relying on the display.

## Models and licences

All models and libraries are under permissive licences, so the worker can be shipped to gyms commercially without publishing source code:

| Part | Model / library | Licence |
| --- | --- | --- |
| People detection | YOLOX-S (`yolox_s.onnx`, default) or YOLOX-Tiny, official Megvii release | Apache-2.0 |
| Inference | ONNX Runtime | MIT |
| Tracking | Supervision ByteTrack | MIT |
| Joints for repetition counting | MediaPipe Pose (BlazePose, model shipped in `mediapipe==0.10.21`) | Apache-2.0 |

Keep the licence and NOTICE texts of these projects with delivered images. The YOLOX weights were trained on COCO (annotations CC BY 4.0).

Benchmark before the switch from Ultralytics YOLO11n (AGPL-3.0), on COCO images with ground-truth labels, 4 CPU threads:

| | YOLO11n (before) | YOLOX-S | YOLOX-Tiny |
| --- | --- | --- | --- |
| Person AP50-95, all sizes | 0.54 | 0.55 | 0.48 |
| Person AP50-95, people from 96 px | 0.77 | 0.78 | 0.73 |
| Recall at 90 % precision, people from 96 px | 0.89-0.92 | 0.92 | 0.95 |
| Recall at threshold 0.35, people under 96 px | 0.34 | 0.57 | 0.39 |
| Foot point error (median, share of body height) | 2 % | 3 % | 3 % |
| CPU time per frame | 32-41 ms | 74-83 ms | 23-26 ms |

Joint angles for repetition counting (knees and elbows, labelled COCO people, zone around their feet): YOLO11n-pose delivered an angle in 91 % of cases with a median error of 6.5 degrees; YOLOX-S + MediaPipe delivers one in 82 % with 8.1 degrees median, and an equal share within 15 degrees (71 % vs 69 %). Fewer frames with an angle are the only measurable difference; check counting with real sets at the first gym. The COCO images are part of the training data of YOLO11 and YOLOX (not of MediaPipe), and gym camera angles differ, so validate at each site.
