/** "Der grüne Faden": one thread through every field of the studio, past the numbered machines in order, ending at the bill.
 *  The puzzle comes from the day alone, so everybody gets the same one and no server is asked. */
export type Puzzle = { size: number; stops: number[]; walls: number[][]; solution: number[] };

const FIRST_DAY = Date.UTC(2026, 11, 31);
/** Number of the puzzle, counted from the visitor's own calendar day. */
export const puzzleNumber = (now: Date) => Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - FIRST_DAY) / 86_400_000) + 1;
export const puzzleDate = (number: number) => new Date(FIRST_DAY + (number - 1) * 86_400_000);

/** Fields and stops per weekday, Sunday first: small at the start of the week, large at the weekend. */
const WEEK = [[7, 9], [5, 6], [5, 5], [6, 8], [6, 7], [6, 6], [7, 10]];
export const puzzleSize = (number: number) => WEEK[puzzleDate(number).getUTCDay()][0];

export type Move = { path: number[]; stopped?: "wall" | "order" | "early" };
export type Rules = { puzzleOf: (number: number) => Puzzle; pull: (puzzle: Puzzle, path: number[], target: number) => Move; hint: (puzzle: Puzzle, path: number[]) => number[] };
type Exports = {
  memory: WebAssembly.Memory; __wasm_call_ctors: () => void; blood_alloc: (bytes: number, align: number) => number;
  faden_puzzle: (number: number, size: number, count: number, out: number, length: number) => number;
  faden_pull: (size: number, stops: number, stopCount: number, walls: number, wallCount: number, path: number, room: number, length: number, target: number) => number;
  faden_hint: (solution: number, count: number, path: number, room: number, length: number) => number;
};
const STOPPED = [undefined, "wall", "order", "early"] as const;

/** Starts the rules, which are written in Blood (tools/faden). Four places in its memory pass the fields back and forth. */
export async function loadRules(module: BufferSource): Promise<Rules> {
  const { instance } = await WebAssembly.instantiate(module);
  const blood = instance.exports as Exports;
  blood.__wasm_call_ctors();
  const base = blood.blood_alloc(512, 16) >>> 0, [A, B, C] = [base, base + 128, base + 256];
  // The memory may grow and move, so it is looked up each time.
  const write = (place: number, cells: number[]) => { new Uint8Array(blood.memory.buffer).set(cells, place); return cells.length; };
  const read = (place: number, length: number) => [...new Uint8Array(blood.memory.buffer, place, length)];
  return {
    puzzleOf(number) {
      const [size, count] = WEEK[puzzleDate(number).getUTCDay()], total = size * size;
      const cells = read(A, blood.faden_puzzle(number, size, count, A, 128)), walls = cells.slice(total + count);
      return { size, solution: cells.slice(0, total), stops: cells.slice(total, total + count), walls: Array.from({ length: walls.length / 2 }, (_, index) => [walls[index * 2], walls[index * 2 + 1]]) };
    },
    pull({ size, stops, walls }, path, target) {
      const result = blood.faden_pull(size, A, write(A, stops), B, write(B, walls.flat()), C, 64, write(C, path), target);
      const stopped = STOPPED[result >> 8], way = read(C, result & 255);
      return stopped ? { path: way, stopped } : { path: way };
    },
    hint: ({ solution }, path) => read(C, blood.faden_hint(A, write(A, solution), C, 64, write(C, path))),
  };
}
export const isDone = ({ size }: Puzzle, path: number[]) => path.length === size * size;

/** How somebody did against the time in a challenge. */
export const duel = (seconds: number, beat: number) => { const gap = Math.abs(seconds - beat), by = gap < 60 ? `${gap} ${gap === 1 ? "Sekunde" : "Sekunden"}` : `${clock(gap)} Minuten`;
  return !gap ? "Genau gleich schnell wie die Herausforderung." : seconds < beat ? `Herausforderung gewonnen: ${by} schneller.` : `Die Herausforderung war ${by} schneller.`; };

/** Solved days as part of an address: "1.45.0_2.30.1". Takes the score from the browser inside an app to the real one. */
export type Days = Record<number, [seconds: number, hints: number]>;
export const packDays = (days: Days) => Object.entries(days).slice(-31).map(([number, score]) => [number, ...score].join(".")).join("_");
export const unpackDays = (text: string, today: number): Days => Object.fromEntries([...text.matchAll(/(?:^|_)(\d{1,5})\.(\d{1,5})\.(\d{1,2})(?=_|$)/g)].map(match => match.slice(1).map(Number)).filter(([number, seconds]) => number >= 1 && number <= today && seconds > 0).map(([number, seconds, hints]) => [number, [seconds, hints]]));

/** Play bill of the month, with the amounts of the example plan. A missed day costs nothing. */
export const playBill = (days: number, price: number, reward: number) => Math.max(0, price - days * reward);

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
