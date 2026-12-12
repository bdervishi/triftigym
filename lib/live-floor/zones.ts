// Geometry for device zones drawn on the camera image. Points are normalized: 0..1 of width and height,
// the same format the camera worker reads (worker.py, zones.json).

export type Point = [number, number];
export type ZoneDevice = { id: string; name: string; zone_polygon?: Point[] | null; camera_id?: string | null; camera?: { id: string } | null };

/** Smallest zone the editor accepts: 0.05 % of the image. Smaller areas are almost always a mis-click. */
export const MIN_ZONE_AREA = 0.0005;
export const ZONE_COLORS = ["#35df89", "#4cc9f0", "#ffb547", "#f472b6", "#a78bfa", "#facc15", "#fb7185", "#2dd4bf"];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const roundPoint = ([x, y]: Point): Point => [Number(clamp(x).toFixed(4)), Number(clamp(y).toFixed(4))];

export function rectPolygon(a: Point, b: Point): Point[] {
  const [x1, x2] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y1, y2] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return ([[x1, y1], [x2, y1], [x2, y2], [x1, y2]] as Point[]).map(roundPoint);
}

export function polygonArea(points: Point[]): number {
  let sum = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    sum += x * ny - nx * y;
  });
  return Math.abs(sum) / 2;
}

export function isValidZone(points: Point[] | null | undefined): points is Point[] {
  return Array.isArray(points) && points.length >= 3 && points.length <= 30 && polygonArea(points) >= MIN_ZONE_AREA;
}

/** Label position: area centroid, falling back to the vertex mean for degenerate shapes. */
export function centroid(points: Point[]): Point {
  if (!points.length) return [0.5, 0.5];
  let area = 0, cx = 0, cy = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    const cross = x * ny - nx * y;
    area += cross; cx += (x + nx) * cross; cy += (y + ny) * cross;
  });
  if (Math.abs(area) < 1e-9) return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
  return [cx / (3 * area), cy / (3 * area)];
}

/** Moves a whole zone, stopping at the image border so its shape stays intact. */
export function translateZone(points: Point[], dx: number, dy: number): Point[] {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const sx = Math.min(Math.max(dx, -Math.min(...xs)), 1 - Math.max(...xs));
  const sy = Math.min(Math.max(dy, -Math.min(...ys)), 1 - Math.max(...ys));
  return points.map(([x, y]) => roundPoint([x + sx, y + sy]));
}

/** Inserts a point in the middle of the edge after `index` (for finer outlines). */
export function insertMidpoint(points: Point[], index: number): Point[] {
  if (points.length >= 30) return points;
  const a = points[index], b = points[(index + 1) % points.length];
  return [...points.slice(0, index + 1), roundPoint([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), ...points.slice(index + 1)];
}

export const deviceCameraId = (device: ZoneDevice) => device.camera_id ?? device.camera?.id ?? null;

/** zones.json for the camera worker: `python worker.py --zones gymora-zones-<camera>.json`. */
export function workerConfig(cameraId: string, devices: ZoneDevice[]) {
  return {
    camera_id: cameraId,
    devices: devices
      .filter(device => deviceCameraId(device) === cameraId && isValidZone(device.zone_polygon))
      .map(device => ({ device_id: device.id, name: device.name, polygon: device.zone_polygon as Point[] })),
  };
}

export function downloadWorkerConfig(cameraId: string, devices: ZoneDevice[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(workerConfig(cameraId, devices), null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `gymora-zones-${cameraId}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
