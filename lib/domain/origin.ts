/** Where somebody comes from (?von=reddit); anything unusual counts as "direkt". */
export const waitlistSource = (value: unknown, fallback = "direkt") => {
  const text = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{1,30}$/.test(text) ? text : fallback;
};

/** Origin of an entry that comes through the calculator: "reddit-rechner". */
export const calculatorSource = (from: string) => from === "direkt" || from === "rechner" ? "rechner" : from.endsWith("-rechner") ? from : `${from.slice(0, 22)}-rechner`;

/** Pages on the way to the waiting list. Only they carry the origin on. */
const ON_THE_WAY = ["/", "/warteliste", "/rechner", "/rundgang/beispiel"];

/** Keeps the origin in the address when somebody looks around first. Nothing is stored on the device. */
export function withOrigin(href: string, from: string | null) {
  const [, path, query, hash] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(href) ?? [];
  const source = waitlistSource(from, "");
  if (!source || !ON_THE_WAY.includes(path)) return href;
  const params = new URLSearchParams(query);
  params.set("von", source);
  return `${path}?${params}${hash ?? ""}`;
}
