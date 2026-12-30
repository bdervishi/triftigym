import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { filmPosition, nearestReady, packOrder, readPackHead } from "@/lib/domain/scroll-pack";

describe("scroll film", () => {
  it("brings every picture once, the rough film first", () => {
    const order = packOrder(159);
    expect(order.slice(0, 3)).toEqual([0, 16, 32]);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 159 }, (_, index) => index));
  });
  it("falls back to the closest picture that has arrived", () => {
    expect(nearestReady(20, 159, index => index % 16 === 0)).toBe(16);
    expect(nearestReady(3, 159, () => false)).toBeNull();
  });
  it("holds the first and the last picture", () => {
    expect(filmPosition(-1, 159)).toBe(0); expect(filmPosition(0.04, 159)).toBe(0);
    expect(filmPosition(0.95, 159)).toBe(158); expect(filmPosition(2, 159)).toBe(158);
    expect(filmPosition(0.5, 159)).toBeGreaterThan(70);
  });
  it("waits for the whole head", () => expect(readPackHead(new Uint8Array(11))).toBeNull());
  it.each(["hoch", "quer"])("the file for %s is complete and starts where the still picture does", shape => {
    const data = new Uint8Array(readFileSync(`public/filme/mitglied-scroll-${shape}.bin`)), head = readPackHead(data)!;
    expect(head).toMatchObject({ count: 159, first: 6, step: 3 });
    expect(head.bytes + head.sizes.reduce((sum, size) => sum + size, 0)).toBe(data.length);
    let at = head.bytes;
    for (const size of head.sizes) { expect(String.fromCharCode(...data.subarray(at, at + 4))).toBe("RIFF"); at += size; }
    expect(Buffer.compare(data.subarray(head.bytes, head.bytes + head.sizes[0]), readFileSync(`public/filme/mitglied-scroll-${shape}.webp`))).toBe(0);
  });
});
