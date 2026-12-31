/**
 * Studios that stand in the street. A real studio gets in here with its name only after it has agreed in writing;
 * until then there is just the invented sample studio, and it says so on its sign, on its card and in the list.
 */
export type Place = {
  id: string; name: string; /** Stands on the sign, the card and the list, so nobody takes it for a partner. */ tag: string; text: string;
  /** Page behind the door. */ door: string; action: string;
  /** Foot of the house wall from left to right, seen from the street, in LV95 metres without the first digits, and how much of it the studio takes. */
  wall: [[number, number], [number, number]]; wide: number;
};
export const PLACES: Place[] = [{
  id: "beispiel", name: "Beispielstudio", tag: "Erfunden", text: "So kann ein Studio auf Gymora aussehen. Dieses hier gibt es nicht wirklich.", door: "/rundgang/beispiel", action: "Eintreten",
  wall: [[316.18, 733.62], [327.39, 721.4]], wide: 11.06,
}];
/** The street lies in this quarter; its wishes appear on the square. */
export const QUARTER = { code: "8004", name: "Kreis 4" };
/** Fewer wishes are not shown: they would say little, and could point to single people. */
export const MIN_WISHES = 5;
