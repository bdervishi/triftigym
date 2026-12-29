import { type Tour, type TourScene } from "@/lib/domain/tour";

/** Computer-generated sample studio (rendered with Blender). It is not a real studio and is always labelled as an example. */
export const DEMO_TOUR_SLUG = "beispiel";
const EYE = 1.62, FLOOR = 0.45;
// Positions in the 3D model in metres (x to the east, y to the north); all pictures face north.
const ROOMS: { id: string; at: [number, number]; startYaw: number; title: string; description: string; to: string[] }[] = [
  { id: "eingang", at: [-9, -1.2], startYaw: 14, title: "Eingang", description: "Einchecken per QR-Code am Empfang. Von hier siehst du die ganze Trainingsfläche.", to: ["cardio", "functional", "hanteln"] },
  { id: "cardio", at: [-0.45, -3.35], startYaw: 140, title: "Cardio", description: "Sieben Laufbänder mit Blick nach draussen und fünf Bikes.", to: ["eingang", "functional"] },
  { id: "functional", at: [2.2, 0], startYaw: 78, title: "Functional", description: "Kunstrasenbahn mit Schlitten, Kettlebells und Sprungboxen.", to: ["eingang", "cardio", "hanteln", "kraft", "bikes"] },
  { id: "hanteln", at: [-1, 3.5], startYaw: 4, title: "Freihanteln", description: "Drei Hantelregale vor der Spiegelwand und vier Bänke.", to: ["eingang", "functional", "kraft"] },
  { id: "kraft", at: [6.9, 3.3], startYaw: 18, title: "Kraft", description: "Drei Power Racks mit eigener Plattform, Kabelzug und geführte Geräte.", to: ["hanteln", "functional", "bikes"] },
  { id: "bikes", at: [9.25, -4.6], startYaw: -72, title: "Bike-Studio", description: "Eigener Kursraum mit Lichtstimmung für Indoor-Cycling.", to: ["functional", "kraft"] },
];
// Through the door of the bike studio instead of its wall.
const DOORS: Record<string, [number, number]> = { "functional>bikes": [9.25, -1.65], "bikes>functional": [8.4, -1.65] };
const round = (value: number) => Math.round(value * 10) / 10;
export const DEMO_TOUR: Tour = {
  gymId: DEMO_TOUR_SLUG, slug: DEMO_TOUR_SLUG, name: "Beispielstudio", city: "", published: true, public: true,
  scenes: ROOMS.map((room): TourScene => ({
    id: room.id, title: room.title, description: room.description, startYaw: room.startYaw, url: `/rundgang/${room.id}.webp`, previewUrl: `/rundgang/${room.id}-s.webp`,
    links: room.to.map(to => {
      const target = ROOMS.find(other => other.id === to)!, at = DOORS[`${room.id}>${to}`] ?? target.at, dx = at[0] - room.at[0], dy = at[1] - room.at[1];
      return { to, yaw: round(Math.atan2(dx, dy) * 180 / Math.PI), pitch: round(-Math.atan2(EYE - FLOOR, Math.hypot(dx, dy)) * 180 / Math.PI) };
    }),
  })),
};
