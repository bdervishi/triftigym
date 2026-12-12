# Gymora Live Floor worker

The worker uses Ultralytics person detection and Supervision ByteTrack to estimate whether a person is inside each configured equipment polygon. It posts only device ID, occupancy, and confidence to Gymora. It never uploads frames or tracking IDs. A camera heartbeat older than 20 seconds is displayed as offline. Run one worker process and one zone file per camera source; each process can monitor several device polygons from its own camera.

## Setup

1. Apply `supabase/migrations/0012_live_floor.sql` (already applied in this environment per operator confirmation).
2. Create an enabled `gym_cameras` row and matching `gym_devices` rows. Set each device's `camera_id` to that camera. Store zone polygons as normalized `[0..1]` image coordinates in `zone_polygon`.
3. Set the same random high-entropy `LIVE_FLOOR_INGEST_TOKEN` in the Gymora server environment and the worker environment. Set `SUPABASE_SERVICE_ROLE_KEY` only on the server.
4. Install dependencies in an isolated Python environment: `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`.
5. Copy `zones.example.json`, replace camera/device UUIDs and draw each polygon in normalized frame coordinates. Keep RTSP credentials out of source files.
6. Run from this directory:

```sh
export GYMORA_API_URL="https://your-gymora-domain"
export LIVE_FLOOR_INGEST_TOKEN="same-secret-as-server"
export CAMERA_RTSP_URL="rtsp://camera-address/stream"
python worker.py --zones zones.json
```

For a local file, pass `--source ./sample.mp4`. It loops the file as a test feed. On Gymora pages use `/admin/live-floor`, `/gym/live-floor`, and `/member/live-floor`.

## Multiple cameras on one edge host

Copy `compose.example.yaml` to `compose.yaml`, create `zones/cardio.json` and `zones/strength.json` from each camera's downloaded worker configuration, then set `GYMORA_API_URL`, `LIVE_FLOOR_INGEST_TOKEN`, `CAMERA_CARDIO_RTSP_URL`, and `CAMERA_STRENGTH_RTSP_URL` in the host environment (or a protected, untracked `.env`). Start both independent workers with `docker compose -f compose.yaml up -d --build`. Each camera has its own stream, camera ID, heartbeat, and device zones; they share only the local model cache.

## Reliability

- Network errors, timeouts and server errors never stop the worker. It keeps analysing and sends the newest state in the background, retrying every 2, 4, 8 and at most 15 seconds. A rejected token (401), a disabled camera (403) or an outdated zone file (400) is logged once and retried every 60 seconds.
- Only the newest camera frame is analysed (`--max-fps`, default 5), so the shown state does not lag behind a slow CPU. A stalled RTSP stream is reopened automatically. Smaller `--imgsz` values (e.g. 480) reduce CPU load further.
- While no fresh frame is analysed, nothing is sent, so Gymora shows the camera as offline after 20 seconds instead of an outdated state.
- `GYMORA_API_URL` must use `https://` (only `http://localhost` is allowed for local tests), so the ingest token is never sent unencrypted.
- The zone file is checked at start (UUIDs, no duplicate devices, normalised points). Download it again after changing zones in Gymora.
- `SIGTERM` (e.g. `docker compose down`) stops the worker cleanly.

Logic tests without camera, model or network: `python -m unittest test_occupancy`.

## Important behavior

- Detection class is person (COCO class 0); zone polygons identify individual machines.
- A person in a zone marks it occupied. Short detection gaps up to `--leave-seconds` (default 3) are ignored. After that the device is `clearing` for `--grace-seconds` (default 12), then `available`. If the person comes back while it is clearing, the session continues.
- `confidence` is the configured detector threshold, not a calibrated per-zone occupancy probability.
- Validate camera angle, occlusion, and polygon placement at each site before relying on the display.
- Ultralytics distributes its models under AGPL-3.0; review licensing for commercial deployment before shipping the worker.
