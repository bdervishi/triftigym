/** "Der grüne Faden": one thread through every field of the studio, past the numbered machines in order, ending at the bill.
 *  Rules only. The puzzle comes from the day alone, so everybody gets the same one and no server is asked. */
export type Puzzle = { size: number; stops: number[]; walls: Set<number>; solution: number[] };

const FIRST_DAY = Date.UTC(2026, 11, 31);
/** Number of the puzzle, counted from the visitor's own calendar day. */
export const puzzleNumber = (now: Date) => Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - FIRST_DAY) / 86_400_000) + 1;
export const puzzleDate = (number: number) => new Date(FIRST_DAY + (number - 1) * 86_400_000);

/** Fields and stops per weekday, Sunday first: small at the start of the week, large at the weekend. */
const WEEK = [[7, 9], [5, 6], [5, 5], [6, 8], [6, 7], [6, 6], [7, 10]];
export const puzzleSize = (number: number) => WEEK[puzzleDate(number).getUTCDay()][0];

/** Same wall from both sides: smaller field first. */
export const wallKey = (a: number, b: number) => Math.min(a, b) * 64 + Math.max(a, b);

function neighbours(size: number) {
  return Array.from({ length: size * size }, (_, cell) => {
    const column = cell % size;
    return [cell - size, cell + 1, cell + size, cell - 1].filter((next, side) => next >= 0 && next < size * size && !(side === 1 && column === size - 1) && !(side === 3 && column === 0));
  });
}

/** Mulberry32: whole numbers only, so every device draws the same puzzle. */
function dice(seed: number) {
  return (sides: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % sides;
  };
}

/** Random way over all fields: start with a snake and keep bending one of its ends (backbite). */
function randomWay(size: number, next: number[][], roll: (sides: number) => number) {
  let way = next.map((_, cell) => { const row = Math.floor(cell / size); return row % 2 ? row * size + size - 1 - cell % size : cell; });
  for (let turn = 0; turn < size * size * 12; turn++) {
    if (roll(2)) way.reverse();
    const options = next[way[0]].filter(cell => cell !== way[1]);
    const at = way.indexOf(options[roll(options.length)]);
    way = [...way.slice(0, at).reverse(), ...way.slice(at)];
  }
  return way;
}

/** Looks for a way that differs from the known one. "tired" when the search gets too long for a phone. */
function otherWay({ size, stops, walls, solution }: Puzzle, next: number[][]): number[] | "tired" | null {
  const open = next.map((cells, cell) => cells.filter(other => !walls.has(wallKey(cell, other))));
  const total = size * size;
  const numberAt = new Map(stops.map((cell, index) => [cell, index]));
  const seen = new Uint8Array(total);
  const way = [stops[0]];
  seen[stops[0]] = 1;
  const goal = stops[stops.length - 1];
  let steps = 0;
  const reachable = (head: number) => {
    const mark = Uint8Array.from(seen);
    const queue = [head];
    let count = 0, ends = 0;
    for (const cell of queue) for (const other of open[cell]) if (!mark[other]) { mark[other] = 1; queue.push(other); count++; }
    if (count !== total - way.length) return false;
    for (let cell = 0; cell < total; cell++) if (!seen[cell] && cell !== goal && open[cell].filter(other => !seen[other] || other === head).length < 2) ends++;
    return ends === 0;
  };
  const go = (head: number, due: number): boolean | "tired" => {
    if (way.length === total) return head === goal && way.some((cell, index) => cell !== solution[index]);
    if (++steps > 60_000) return "tired";
    if (head === goal || !reachable(head)) return false;
    for (const cell of open[head]) {
      const stop = numberAt.get(cell);
      if (seen[cell] || (stop !== undefined && stop !== due)) continue;
      seen[cell] = 1; way.push(cell);
      const found = go(cell, stop === undefined ? due : due + 1);
      if (found) return found;
      seen[cell] = 0; way.pop();
    }
    return false;
  };
  const found = go(stops[0], 1);
  return found === "tired" ? found : found ? way : null;
}

/** Puzzle of a day. Walls go up until only one way is left, so a hint is always right. */
export function puzzleOf(number: number): Puzzle {
  const [size, count] = WEEK[puzzleDate(number).getUTCDay()];
  const next = neighbours(size);
  for (let attempt = 0; ; attempt++) {
    const roll = dice(Math.imul(number, 7919) + attempt);
    const solution = randomWay(size, next, roll);
    const last = solution.length - 1;
    // Machines spread evenly over the way, each moved a little.
    const stops = Array.from({ length: count }, (_, index) => index === 0 ? 0 : index === count - 1 ? last : Math.round(index * last / (count - 1)) + roll(3) - 1).map(at => solution[at]);
    const puzzle: Puzzle = { size, stops, walls: new Set(), solution };
    const used = new Set(solution.slice(1).map((cell, index) => wallKey(solution[index], cell)));
    let other = otherWay(puzzle, next);
    while (Array.isArray(other) && puzzle.walls.size <= size * 2) {
      const extra = other.slice(1).map((cell, index) => wallKey((other as number[])[index], cell)).filter(key => !used.has(key));
      puzzle.walls.add(extra[roll(extra.length)]);
      other = otherWay(puzzle, next);
    }
    if (other === null) return puzzle;
  }
}

export type Move = { path: number[]; stopped?: "wall" | "order" | "early" };
/** Thread after somebody points at a field: back to a field it already crosses, or straight on as far as the rules allow. */
export function pull({ size, stops, walls }: Puzzle, path: number[], target: number): Move {
  const at = path.indexOf(target);
  if (at >= 0) return { path: path.slice(0, at + 1) };
  const way = [...path];
  let due = stops.filter(cell => way.includes(cell)).length;
  while (way[way.length - 1] !== target) {
    const head = way[way.length - 1];
    const down = Math.floor(target / size) - Math.floor(head / size), right = target % size - head % size;
    if (down && right) return { path: way };
    const cell = head + (down ? Math.sign(down) * size : Math.sign(right));
    const stop = stops.indexOf(cell);
    if (walls.has(wallKey(head, cell))) return { path: way, stopped: "wall" };
    if (way.includes(cell)) return { path: way };
    if (stop >= 0 && stop !== due) return { path: way, stopped: "order" };
    if (stop === stops.length - 1 && way.length !== size * size - 1) return { path: way, stopped: "early" };
    if (stop >= 0) due++;
    way.push(cell);
  }
  return { path: way };
}
export const isDone = ({ size }: Puzzle, path: number[]) => path.length === size * size;

/** Takes back what is wrong and lays the next three fields. */
export function hint({ solution }: Puzzle, path: number[]) {
  const wrong = path.findIndex((cell, index) => cell !== solution[index]);
  return solution.slice(0, (wrong < 0 ? path.length : wrong) + 3);
}

/** Play bill of the month, with the amounts of the example plan. A missed day costs nothing. */
export const playBill = (days: number, price: number, reward: number) => Math.max(0, price - days * reward);

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
