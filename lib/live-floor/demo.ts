// Sample studio for the presentation mode of the zone editor and the entrance screen. Never sent anywhere.
import type { Point } from "@/lib/live-floor/zones";
import type { Occupancy } from "@/lib/live-floor/status";

export type LiveDevice = {
  id: string; gym_id: string; camera_id: string | null; name: string; category: string;
  zone_polygon: Point[]; max_minutes?: number | null; occupancy: Occupancy; occupied_since?: string | null;
  camera_online?: boolean; camera?: { id: string; name: string } | null; gym?: { name?: string; city?: string } | null;
};
export type LiveCamera = { id: string; gym_id: string; name: string; enabled?: boolean; last_seen_at?: string | null };
export type LiveGym = { id: string; name: string; city?: string | null };
export type ManageInfo = { admin: boolean; gyms: { gym_id: string; role: string }[] };
export type LiveFloorData = { devices: LiveDevice[]; cameras: LiveCamera[]; gyms: LiveGym[]; manage?: ManageInfo };

export const DEMO_GYM_ID = "demo-gym";

export function demoLiveFloor(now = Date.now()): LiveFloorData {
  const seen = new Date(now - 2_000).toISOString();
  const since = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const gym = { name: "Gymora Demo Studio", city: "Dietikon" };
  const cardio = { id: "demo-cam-1", name: "Cardio · Fensterfront" };
  const kraft = { id: "demo-cam-2", name: "Kraftbereich · Mitte" };
  const device = (id: string, camera: typeof cardio, name: string, category: string, zone: Point[], occupancy: Occupancy, max: number | null, minutes?: number): LiveDevice =>
    ({ id, gym_id: DEMO_GYM_ID, camera_id: camera.id, name, category, zone_polygon: zone, max_minutes: max, occupancy, occupied_since: minutes === undefined ? null : since(minutes), camera_online: true, camera, gym });
  return {
    gyms: [{ id: DEMO_GYM_ID, ...gym }],
    cameras: [{ id: cardio.id, gym_id: DEMO_GYM_ID, name: cardio.name, enabled: true, last_seen_at: seen }, { id: kraft.id, gym_id: DEMO_GYM_ID, name: kraft.name, enabled: true, last_seen_at: seen }],
    manage: { admin: false, gyms: [{ gym_id: DEMO_GYM_ID, role: "gym_owner" }] },
    devices: [
      device("demo-1", cardio, "Laufband 1", "Cardio", [[0.05, 0.52], [0.24, 0.5], [0.27, 0.92], [0.06, 0.95]], "occupied", 30, 12),
      device("demo-2", cardio, "Laufband 2", "Cardio", [[0.29, 0.5], [0.47, 0.49], [0.49, 0.91], [0.31, 0.92]], "available", 30),
      device("demo-3", cardio, "Rudergerät", "Cardio", [[0.53, 0.58], [0.93, 0.56], [0.95, 0.86], [0.55, 0.9]], "occupied", 30, 34),
      device("demo-4", kraft, "Bankdrücken", "Kraft", [[0.08, 0.45], [0.36, 0.45], [0.36, 0.88], [0.08, 0.88]], "occupied", 15, 21),
      device("demo-5", kraft, "Beinpresse", "Kraft", [[0.42, 0.4], [0.66, 0.4], [0.66, 0.84], [0.42, 0.84]], "clearing", 15),
      device("demo-6", kraft, "Kabelzug", "Kraft", [[0.72, 0.35], [0.94, 0.35], [0.94, 0.8], [0.72, 0.8]], "available", 15),
    ],
  };
}
