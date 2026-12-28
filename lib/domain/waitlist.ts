export type WaitlistEntry = { id: string; email: string; postal_code: string; wish: string | null; source: string; created_at: string; confirmed_at: string | null };
export type CalculatorUse = { day: string; source: string; uses: number };
export const WAITLIST_GOAL = 100;

const rank = (counts: Map<string, { label: string; value: number }>) => [...counts.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "de"));
function tally(values: string[]) {
  const counts = new Map<string, { label: string; value: number }>();
  for (const label of values) { const key = label.toLocaleLowerCase("de-CH"); const seen = counts.get(key); if (seen) seen.value += 1; else counts.set(key, { label, value: 1 }); }
  return rank(counts);
}

/** Figures for the admin page. Only confirmed addresses count. */
export function waitlistFigures(entries: WaitlistEntry[], uses: CalculatorUse[]) {
  const confirmed = entries.filter(entry => entry.confirmed_at);
  const viaCalculator = confirmed.filter(entry => entry.source.endsWith("rechner")).length;
  const calculatorUses = uses.reduce((total, row) => total + Number(row.uses), 0);
  return {
    confirmed: confirmed.length, open: entries.length - confirmed.length,
    withWish: confirmed.filter(entry => entry.wish).length,
    wishes: tally(confirmed.flatMap(entry => entry.wish ? [entry.wish] : [])),
    places: tally(confirmed.map(entry => entry.postal_code)),
    sources: tally(confirmed.map(entry => entry.source)),
    viaCalculator, calculatorUses, calculatorShare: calculatorUses ? viaCalculator / calculatorUses * 100 : null,
  };
}
