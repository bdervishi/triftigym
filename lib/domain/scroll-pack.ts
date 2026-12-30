/** Pictures of a scroll film in one file: number of pictures, first film picture, step between two, then all sizes, then all pictures. */
export type PackHead = { count: number; first: number; step: number; sizes: number[]; bytes: number };

/** The rough film comes first (every 16th picture), the ones in between later, so scrolling works long before the file is complete. */
export function packOrder(count: number): number[] {
  const order: number[] = [], seen = new Set<number>();
  for (const stride of [16, 8, 4, 2, 1]) for (let index = 0; index < count; index += stride) if (!seen.has(index)) { seen.add(index); order.push(index); }
  return order;
}

/** Null until enough of the file has arrived. */
export function readPackHead(data: Uint8Array): PackHead | null {
  if (data.byteLength < 12) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(0, true), bytes = 12 + count * 4;
  if (data.byteLength < bytes) return null;
  return { count, first: view.getUint32(4, true), step: view.getUint32(8, true), sizes: Array.from({ length: count }, (_, index) => view.getUint32(12 + index * 4, true)), bytes };
}

/** Closest picture that is already there, or null. */
export function nearestReady(target: number, count: number, ready: (index: number) => boolean): number | null {
  for (let away = 0; away < count; away++) {
    if (target - away >= 0 && ready(target - away)) return target - away;
    if (target + away < count && ready(target + away)) return target + away;
  }
  return null;
}

/** Where the film stands for a scroll position from 0 to 1. The first and the last picture stay for a moment. */
export function filmPosition(progress: number, count: number, hold: [number, number] = [0.05, 0.08]): number {
  const inside = (progress - hold[0]) / (1 - hold[0] - hold[1]);
  return Math.min(1, Math.max(0, inside)) * (count - 1);
}
