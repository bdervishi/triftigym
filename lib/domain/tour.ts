import { z } from "zod";

export const TOUR_BUCKET = "gym-tours";
export const MAX_TOUR_SCENES = 15;
/** Way from one area to the next. Angles in degrees: yaw to the right of the picture's centre, pitch upwards. */
export type TourLink = { to: string; yaw: number; pitch: number };
export type TourScene = { id: string; title: string; description: string; startYaw: number; links: TourLink[]; url: string | null; previewUrl: string | null };
export type Tour = { gymId: string; slug: string; name: string; city: string; published: boolean; public: boolean; scenes: TourScene[] };

const angle = (limit: number) => z.number().min(-limit).max(limit);
export const tourSceneSchema = z.object({
  id: z.guid(), title: z.string().trim().min(2).max(40), description: z.string().trim().max(240), startYaw: angle(180),
  links: z.array(z.object({ to: z.guid(), yaw: angle(180), pitch: angle(90) }).strict()).max(MAX_TOUR_SCENES - 1),
}).strict();

export const tourFiles = (gymId: string, sceneId: string) => ({ full: `${gymId}/${sceneId}.jpg`, preview: `${gymId}/${sceneId}-s.jpg` });

/** Any angle as -180 up to (not including) 180. */
export const wrap = (degrees: number) => ((degrees + 180) % 360 + 360) % 360 - 180;
export type View = { yaw: number; pitch: number };

/** Where a direction appears: x and y from -1 to 1 (y upwards), or null when it is behind or outside. `scale` is tan(half the view height). */
export function project(point: View, view: View, scale: number, aspect: number) {
  const rad = Math.PI / 180, yaw = wrap(point.yaw - view.yaw) * rad, pitch = point.pitch * rad, tilt = view.pitch * rad;
  const x = Math.sin(yaw) * Math.cos(pitch), up = Math.sin(pitch), forward = Math.cos(yaw) * Math.cos(pitch);
  const depth = forward * Math.cos(tilt) + up * Math.sin(tilt), y = up * Math.cos(tilt) - forward * Math.sin(tilt);
  if (depth <= 0.05) return null;
  const position = { x: x / depth / scale / aspect, y: y / depth / scale };
  return Math.abs(position.x) < 1.15 && Math.abs(position.y) < 1.15 ? position : null;
}

/** Looking direction on arrival: straight on, as if walking. Known when the target has a way back; otherwise its own start view. */
export function arrivalYaw(from: string, target: Pick<TourScene, "links" | "startYaw">) {
  const back = target.links.find(link => link.to === from);
  return back ? wrap(back.yaw + 180) : target.startYaw;
}

/** Is it a full panorama (twice as wide as high)? */
export const isPanorama = (width: number, height: number) => width >= 2000 && Math.abs(width / height - 2) < 0.03;
