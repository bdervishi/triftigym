// The Live Floor demo on /coach: one minute per second, with the same traffic light as the real board.
import { deviceLight, type DeviceLight } from "./status";

export type Visit = { from: number; until?: number };
export type Visits = Record<string, Visit | undefined>;
export type DemoMachine = { id: string; name: string; limit: number; zone: [number, number][]; box: [number, number, number, number] };

/** Zones and boxes in percent of the picture, as printed by tools/tour-demo/kamera.py. */
export const DEMO_MACHINES: DemoMachine[] = [
  { id: "l5", name: "Laufband 1", limit: 30, zone: [[28.5, 42.3], [19.9, 42.3], [12.2, 51.6], [23.0, 51.6]], box: [12.29, 19.77, 12.86, 30.23] },
  { id: "l4", name: "Laufband 2", limit: 30, zone: [[40.9, 42.3], [32.4, 42.3], [27.9, 51.6], [38.6, 51.6]], box: [27.64, 19.77, 11.57, 30.23] },
  { id: "l3", name: "Laufband 3", limit: 30, zone: [[53.4, 42.3], [44.8, 42.3], [43.5, 51.6], [54.3, 51.6]], box: [42.93, 19.77, 11.93, 30.23] },
  { id: "l2", name: "Laufband 4", limit: 30, zone: [[65.9, 42.3], [57.3, 42.3], [59.2, 51.6], [69.9, 51.6]], box: [58.14, 19.77, 12.43, 30.23] },
  { id: "l1", name: "Laufband 5", limit: 30, zone: [[78.3, 42.3], [69.8, 42.3], [74.8, 51.6], [85.6, 51.6]], box: [73.14, 19.77, 13.21, 30.23] },
  { id: "b3", name: "Bike 1", limit: 30, zone: [[32.4, 69.1], [20.2, 69.1], [8.4, 94.0], [25.4, 94.0]], box: [6.86, 38.56, 21.79, 43.71] },
  { id: "b2", name: "Bike 2", limit: 30, zone: [[56.9, 69.1], [44.8, 69.1], [42.7, 94.0], [59.7, 94.0]], box: [42.36, 38.56, 17.43, 43.71] },
  { id: "b1", name: "Bike 3", limit: 30, zone: [[81.5, 69.1], [69.3, 69.1], [76.9, 94.0], [93.9, 94.0]], box: [73.29, 38.56, 22.43, 43.71] },
];

/** Who is training when the page opens. The third treadmill turns yellow soon. */
export const DEMO_START: Visits = { l5: { from: -12 }, l3: { from: -24 }, b2: { from: -3 } };
const CLEARING_MINUTES = 2;
const STAY_AFTER_LIMIT = 8;
const OPENING_MINUTE = 18 * 60 + 20;

export function demoClock(minute: number): string {
  const day = (OPENING_MINUTE + minute) % (24 * 60);
  return `${String(Math.floor(day / 60)).padStart(2, "0")}:${String(day % 60).padStart(2, "0")}`;
}

export function demoLight(visit: Visit | undefined, limit: number, minute: number): DeviceLight {
  const occupancy = !visit ? "available" : visit.until === undefined ? "occupied" : minute - visit.until < CLEARING_MINUTES ? "clearing" : "available";
  return deviceLight({ occupancy, occupied_since: visit ? new Date(visit.from * 60_000).toISOString() : null, max_minutes: limit }, minute * 60_000);
}

/** Someone arrives at a free machine or leaves the one in use. */
export function toggleMachine(visits: Visits, id: string, minute: number): Visits {
  const visit = visits[id];
  const present = visit !== undefined && visit.until === undefined;
  return { ...visits, [id]: present ? { ...visit, until: minute } : { from: minute } };
}

/** Nobody trains forever: some minutes after the limit the person leaves. Returns the same object when nothing changes. */
export function leaveOverdue(visits: Visits, minute: number): Visits {
  let next = visits;
  for (const { id, limit } of DEMO_MACHINES) {
    const visit = visits[id];
    if (visit && visit.until === undefined && minute - visit.from >= limit + STAY_AFTER_LIMIT) next = { ...next, [id]: { ...visit, until: minute } };
  }
  return next;
}
