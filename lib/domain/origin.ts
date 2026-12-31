/** Where somebody comes from (?von=reddit); anything unusual counts as "direkt". */
export const waitlistSource = (value: unknown, fallback = "direkt") => {
  const text = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{1,30}$/.test(text) ? text : fallback;
};

/** Origin of an entry that comes through the calculator, the game or the city: "reddit-rechner", "reddit-spiel", "reddit-stadt". */
const via = (page: string) => (from: string) => { const channel = from.replace(/-(rechner|spiel|stadt)$/, ""); return ["direkt", "rechner", "spiel", "stadt"].includes(channel) ? page : `${channel.slice(0, 22)}-${page}`; };
export const calculatorSource = via("rechner");
export const gameSource = via("spiel");
export const citySource = via("stadt");

/** Pages on the way to the waiting list. Only they carry the origin on. */
const ON_THE_WAY = ["/", "/warteliste", "/rechner", "/spiel", "/stadt", "/rundgang/beispiel"];

/** Keeps the origin in the address when somebody looks around first. Nothing is stored on the device. */
export function withOrigin(href: string, from: string | null) {
  const [, path, query, hash] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(href) ?? [];
  const source = waitlistSource(from, "");
  if (!source || !ON_THE_WAY.includes(path)) return href;
  const params = new URLSearchParams(query);
  params.set("von", source);
  return `${path}?${params}${hash ?? ""}`;
}
