/** What a device draws. Each step costs roughly half of the next one. */
export type Quality = { name: string; pixels: number; samples: number; mirror: number; rays: number; ripples: boolean; people: number };
export const QUALITIES: Quality[] = [
  { name: "Sparsam", pixels: 420_000, samples: 0, mirror: 0, rays: 14, ripples: false, people: 10 },
  { name: "Mittel", pixels: 800_000, samples: 4, mirror: 14, rays: 20, ripples: true, people: 15 },
  { name: "Hoch", pixels: 1_500_000, samples: 4, mirror: 26, rays: 28, ripples: true, people: 20 },
  { name: "Voll", pixels: 3_200_000, samples: 4, mirror: 44, rays: 40, ripples: true, people: 20 },
];
/**
 * Watches the time between pictures and picks the step that stays smooth. Going down is quick. Going up needs
 * calm seconds, and a step that was too heavy once is not tried again, so the picture never flips to and fro.
 */
export class Pace {
  private window: number[] = []; private calm = 0; private limit = QUALITIES.length - 1; private skip = 20;
  /** Every measured picture, for the report at the end. */
  readonly times: number[] = [];
  constructor(public step: number, private readonly locked = false) {}
  /** Milliseconds since the last picture. Returns true when the quality has changed. */
  add(ms: number) {
    if (this.skip > 0) { this.skip--; return false; }
    if (ms > 4000) return false; // the page was in the background
    this.times.push(ms); if (this.times.length > 20_000) this.times.splice(0, 5000);
    this.window.push(ms); if (this.window.length < 45 && this.window.reduce((a, b) => a + b, 0) < 1800) return false; // a very slow device is not made to wait for 45 pictures
    const middle = [...this.window].sort((a, b) => a - b)[Math.floor(this.window.length / 2)]; this.window = [];
    if (this.locked) return false;
    if (middle > 23 && this.step > 0) { this.limit = this.step - 1; return this.change(-1); }
    this.calm = middle < 18.5 ? this.calm + 1 : 0;
    return this.calm >= 5 && this.step < this.limit ? this.change(1) : false;
  }
  private change(by: number) { this.step += by; this.calm = 0; this.skip = 12; return true; }
  report() {
    if (this.times.length < 30) return null;
    const sorted = [...this.times].sort((a, b) => a - b), mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    return { average: Math.round(1000 / mean), slow: Math.round(1000 / sorted[Math.floor(sorted.length * .95)]), quality: QUALITIES[this.step].name };
  }
}
