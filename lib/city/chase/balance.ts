/**
 * Every number that decides how the chase feels and how hard it is. Metres, seconds, metres per second.
 * After a change run `npx vitest run lib/city/chase`: a robot rides whole rounds and tells whether it is still fair.
 */
export type Kind = "gate" | "door" | "walker" | "ball";
export type Leg = {
  name: string; speed: number; /** Seconds between two hazards. */ gap: number; /** How often each hazard comes, compared with the others. */ kinds: Partial<Record<Kind, number>>;
  /** Most hazards that may threaten at the same time. */ together: number; /** Thread used up per second. */ drain: number; /** Cars that drive around. */ cars: number; /** Stacks of cartons to ride through. */ boxes: number;
};
export const LEGS: Leg[] = [
  { name: "Losfahren", speed: 6.4, gap: 4.6, kinds: { gate: 1 }, together: 1, drain: 1.7, cars: 0, boxes: 3 },
  { name: "Türen auf", speed: 7, gap: 3.9, kinds: { door: 4, gate: 1 }, together: 1, drain: 2.6, cars: 2, boxes: 3 },
  { name: "Feierabend", speed: 7.5, gap: 3.6, kinds: { walker: 3, gate: 2 }, together: 1, drain: 3.5, cars: 4, boxes: 2 },
  { name: "Balltransport", speed: 7.9, gap: 3.1, kinds: { ball: 4, door: 2, gate: 1 }, together: 2, drain: 4.3, cars: 4, boxes: 3 },
  { name: "Endspurt", speed: 8.5, gap: 2.5, kinds: { ball: 3, walker: 2, gate: 3 }, together: 2, drain: 5, cars: 6, boxes: 4 },
];
/** The bicycle. */
export const RIDER = { body: .36, start: 1.9, slow: 4.5, aside: 4.6, grip: 9, air: .35, hop: 3.9, fall: 10.8, early: .16, brake: .42, flow: .1, /** How quickly one gets around a car one leans against. */ past: 2.6 };
/** The street: distance kept from both ends, and from the edges. */
export const STREET = { from: 7, to: 221, left: -5.15, right: .75, first: 30, last: 20 };
export const THREAD = { full: 100, light: 1.12, hit: 18, leg: 24, low: 25 };
/** How long a hazard warns before it acts, and how long before you arrive the warning begins. */
export const HAZARDS: Record<Kind, { warn: number; ahead: number; near: number }> = {
  gate: { warn: 0, ahead: 3, near: .5 },
  door: { warn: .9, ahead: 1.75, near: .6 },
  walker: { warn: 1, ahead: 3, near: .6 },
  ball: { warn: .9, ahead: 2.9, near: .6 },
};
export const GATE = { wide: 1.9, high: .5, clear: .34 };
export const DOOR = { out: 1.05, opens: .28 };
export const WALKER = { body: .3, speed: 1.5 };
export const BALL = { radius: .36, across: 2.3, towards: 1.3, bounce: 2.6 };
export const SAFE = { after: 1.5, keeps: .42 };
export const POINTS = { light: 10, high: 20, jump: 50, near: 30, carton: 5, clean: 250, arrive: 500, thread: 6 };
/** So many lights in a row raise the factor by one; after a while without a light the row ends. */
export const CHAIN = { step: 12, most: 5, rest: 1.8 };
export const GRAB = { reach: .85, high: .85, along: .7 };
/** Points for the second and third star. The first one is for arriving. */
export const STARS = [0, 11000, 15000];
export type Gift = "magnet" | "spool" | "springs" | "helmet" | "thrift";
export const GIFTS: Record<Gift, { name: string; text: string }> = {
  magnet: { name: "Magnet", text: "Lichter kommen von weiter her zu dir." },
  spool: { name: "Dicke Spule", text: "Mehr Faden, und er ist sofort wieder voll." },
  springs: { name: "Federung", text: "Du hüpfst höher, Sprünge zählen doppelt." },
  helmet: { name: "Helm", text: "Die nächsten zwei Stösse kosten nichts." },
  thrift: { name: "Sparsam", text: "Dein Faden hält ein Viertel länger." },
};
export const GIFT = { magnet: 1.9, spool: 35, springs: 1.16, helmet: 2, thrift: .75 };
/** Most loose things in the street at once. The oldest make room. */
export const LOOSE = 54;
