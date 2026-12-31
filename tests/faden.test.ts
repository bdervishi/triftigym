import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clock, duel, isDone, loadRules, packDays, playBill, puzzleDate, puzzleNumber, puzzleSize, unpackDays } from "@/lib/domain/faden";
import { calculatorSource, gameSource } from "@/lib/domain/origin";
import { waitlistChannels, waitlistFigures } from "@/lib/domain/waitlist";

// The same file the browser gets.
const { puzzleOf, pull, hint } = await loadRules(readFileSync("public/spiel/faden.wasm"));

describe("Der grüne Faden", () => {
  it("gives every day a puzzle whose solution follows the rules", () => {
    for (let number = 1; number <= 60; number++) {
      const puzzle = puzzleOf(number), { size, stops, walls, solution } = puzzle;
      expect(new Set(solution).size).toBe(size * size);
      solution.slice(1).forEach((cell, index) => {
        const gap = Math.abs(cell - solution[index]);
        expect(gap === size || (gap === 1 && Math.floor(cell / size) === Math.floor(solution[index] / size))).toBe(true);
        expect(walls.some(wall => wall.includes(cell) && wall.includes(solution[index]))).toBe(false);
      });
      const order = stops.map(stop => solution.indexOf(stop));
      expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
      expect([order[0], order.at(-1)]).toEqual([0, size * size - 1]);
      let path = [stops[0]];
      for (const cell of solution.slice(1)) path = pull(puzzle, path, cell).path;
      expect(isDone(puzzle, path)).toBe(true);
    }
  });
  it("draws the same puzzle on every device", () => {
    const { stops, walls } = puzzleOf(5);
    expect({ stops, walls }).toEqual({ stops: [22, 19, 1, 6, 12, 16], walls: [[8, 9], [12, 17]] });
  });
  it("counts the visitor's calendar days, also over the change of summer time", () => {
    expect(puzzleNumber(new Date(2026, 11, 31, 23, 59))).toBe(1);
    expect(puzzleNumber(new Date(2027, 0, 1, 0, 0))).toBe(2);
    expect(puzzleNumber(new Date(2027, 2, 29, 0, 5)) - puzzleNumber(new Date(2027, 2, 28, 0, 5))).toBe(1);
    expect(puzzleDate(5).toISOString()).toBe("2027-01-04T00:00:00.000Z");
    expect([puzzleSize(4), puzzleSize(5)]).toEqual([7, 5]);
  });
  it("stops at walls, at a machine out of turn and at a bill that comes too early", () => {
    const puzzle = { size: 3, stops: [0, 2, 8], walls: [[0, 3]], solution: [0, 1, 2, 5, 4, 3, 6, 7, 8] };
    expect(pull(puzzle, [0], 3)).toEqual({ path: [0], stopped: "wall" });
    expect(pull(puzzle, [0], 2)).toEqual({ path: [0, 1, 2] });
    expect(pull(puzzle, [0, 1, 2], 8)).toEqual({ path: [0, 1, 2, 5], stopped: "early" });
    expect(pull({ ...puzzle, stops: [0, 8, 2, 6] }, [0], 2)).toEqual({ path: [0, 1], stopped: "order" });
    expect(pull(puzzle, [0, 1, 2], 1)).toEqual({ path: [0, 1] });
    expect(pull(puzzle, [0, 1], 5)).toEqual({ path: [0, 1] });
  });
  it("corrects a wrong way before it lays the next fields", () => {
    const puzzle = { size: 3, stops: [0, 8], walls: [], solution: [0, 1, 2, 5, 4, 3, 6, 7, 8] };
    expect(hint(puzzle, [0, 1, 4, 3])).toEqual([0, 1, 2, 5, 4]);
    expect(hint(puzzle, [0, 1, 2, 5, 4, 3, 6, 7])).toEqual(puzzle.solution);
  });
  it("lowers the play bill, never below zero", () => {
    expect([playBill(0, 150, 5), playBill(12, 150, 5), playBill(31, 150, 5)]).toEqual([150, 90, 0]);
    expect([clock(7), clock(125)]).toEqual(["0:07", "2:05"]);
  });
});

describe("Entries from the game", () => {
  it("keep their channel", () => {
    expect(["direkt", "spiel", "instagram", "instagram-spiel", "reddit-rechner"].map(gameSource)).toEqual(["spiel", "spiel", "instagram-spiel", "instagram-spiel", "reddit-spiel"]);
    expect(calculatorSource("instagram-spiel")).toBe("instagram-rechner");
    expect(gameSource("a".repeat(30))).toHaveLength(28);
  });
  it("are counted for the channel and as a whole", () => {
    const entry = (source: string, confirmed = true) => ({ id: source, email: "a@b.test", postal_code: "8004", wish: null, source, created_at: "2027-01-05T10:00:00Z", confirmed_at: confirmed ? "2027-01-05T10:00:00Z" : null });
    const entries = [entry("instagram"), entry("instagram-spiel"), entry("spiel"), entry("flyer-spiel", false), entry("beispiel")];
    expect(waitlistFigures(entries, []).viaGame).toBe(2);
    expect(waitlistChannels(entries, [], null).map(({ name, confirmed, game }) => [name, confirmed, game])).toEqual([["instagram", 2, 1], ["beispiel", 1, 0], ["spiel", 1, 1]]);
  });
  it("says who won a challenge", () => {
    expect(duel(45, 57)).toBe("Herausforderung gewonnen: 12 Sekunden schneller.");
    expect(duel(58, 57)).toBe("Die Herausforderung war 1 Sekunde schneller.");
    expect(duel(150, 57)).toBe("Die Herausforderung war 1:33 Minuten schneller.");
    expect(duel(57, 57)).toBe("Genau gleich schnell wie die Herausforderung.");
  });
  it("carries the score in an address and ignores what cannot be true", () => {
    const days = { 1: [45, 0], 3: [120, 2] } as Record<number, [number, number]>;
    expect(packDays(days)).toBe("1.45.0_3.120.2");
    expect(unpackDays(packDays(days), 3)).toEqual(days);
    expect(unpackDays("0.5.0_2.0.1_9.40.0_x_1.30.0_<b>", 3)).toEqual({ 1: [30, 0] });
  });
});
