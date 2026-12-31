export type WaitlistEntry = { id: string; email: string; postal_code: string; wish: string | null; source: string; created_at: string; confirmed_at: string | null };
export type CalculatorUse = { day: string; source: string; uses: number };
export type WaitlistVisit = { day: string; source: string; visits: number };
export const WAITLIST_GOAL = 100;
/** Below this many views a share says more about chance than about the channel. */
export const MIN_VISITS_FOR_SHARE = 20;

/** Name of a channel as it may stand in a link. Short enough that "-rechner" or "-spiel" still fits behind it. */
export const channelName = (text: string) => text.toLocaleLowerCase("de-CH").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 22).replace(/-+$/, "");
/** "reddit-rechner" is somebody from Reddit who used the calculator first, "reddit-spiel" somebody who played first, "reddit-stadt" somebody who walked through the city. */
const channelOf = (source: string) => source.replace(/-(rechner|spiel|stadt)$/, "") || source;
const viaGame = (source: string) => /(^|-)spiel$/.test(source);
const viaCity = (source: string) => /(^|-)stadt$/.test(source);

export type Channel = { name: string; visits: number | null; calculator: number; confirmed: number; game: number; city: number; share: number | null };
/** What each link brought: views of the page, uses of the calculator, confirmed entries. */
export function waitlistChannels(entries: WaitlistEntry[], uses: CalculatorUse[], visits: WaitlistVisit[] | null): Channel[] {
  const channels = new Map<string, Channel>();
  const get = (source: string) => { const name = channelOf(source); const seen = channels.get(name) ?? { name, visits: visits ? 0 : null, calculator: 0, confirmed: 0, game: 0, city: 0, share: null }; channels.set(name, seen); return seen; };
  for (const row of visits ?? []) { const channel = get(row.source); channel.visits = (channel.visits ?? 0) + Number(row.visits); }
  for (const row of uses) get(row.source).calculator += Number(row.uses);
  for (const entry of entries) if (entry.confirmed_at) { const channel = get(entry.source); channel.confirmed += 1; if (viaGame(entry.source)) channel.game += 1; if (viaCity(entry.source)) channel.city += 1; }
  // Entries from before the views were counted would give more than everybody.
  for (const channel of channels.values()) if (channel.visits !== null && channel.visits >= MIN_VISITS_FOR_SHARE && channel.confirmed <= channel.visits) channel.share = channel.confirmed / channel.visits * 100;
  return [...channels.values()].sort((a, b) => b.confirmed - a.confirmed || (b.visits ?? 0) - (a.visits ?? 0) || b.calculator - a.calculator || a.name.localeCompare(b.name, "de"));
}

const rank = (counts: Map<string, { label: string; value: number }>) => [...counts.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "de"));
function tally(values: string[]) {
  const counts = new Map<string, { label: string; value: number }>();
  for (const label of values) { const key = label.toLocaleLowerCase("de-CH"); const seen = counts.get(key); if (seen) seen.value += 1; else counts.set(key, { label, value: 1 }); }
  return rank(counts);
}

/** Figures for the admin page. Only confirmed addresses count. */
export function waitlistFigures(entries: WaitlistEntry[], uses: CalculatorUse[], now = Date.now()) {
  const confirmed = entries.filter(entry => entry.confirmed_at);
  const viaCalculator = confirmed.filter(entry => entry.source.endsWith("rechner")).length;
  const calculatorUses = uses.reduce((total, row) => total + Number(row.uses), 0);
  return {
    confirmed: confirmed.length, open: entries.length - confirmed.length,
    lastWeek: confirmed.filter(entry => now - Date.parse(entry.confirmed_at!) < 7 * 86_400_000).length,
    withWish: confirmed.filter(entry => entry.wish).length,
    wishes: tally(confirmed.flatMap(entry => entry.wish ? [entry.wish] : [])),
    places: tally(confirmed.map(entry => entry.postal_code)),
    viaGame: confirmed.filter(entry => viaGame(entry.source)).length,
    viaCalculator, calculatorUses, calculatorShare: calculatorUses ? viaCalculator / calculatorUses * 100 : null,
  };
}
