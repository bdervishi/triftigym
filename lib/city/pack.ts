/** One file holds the whole street: houses, ground, roof heights and the walker. Written by tools/stadt/pack.py. */
const KINDS = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array, float32: Float32Array } as const;
type Kind = keyof typeof KINDS;
type Head = { centre: [number, number]; size: number; parts: Record<string, [Kind, number, number]> };

export type Street = {
  /** Middle of the window in metres (x east, z south) and its edge length. */
  centre: [number, number]; size: number;
  house: { position: Int16Array; face: Uint8Array; wall: Uint16Array };
  /** Terrain in centimetres, every two metres, first row in the north. */
  ground: Int16Array;
  /** Two pixels per metre: kerb (128 is the edge, above is road), distance to the houses, green, square. */
  area: Uint8Array<ArrayBuffer>;
  /** Height of the roofs in half metres, one pixel per metre. */
  roofs: Uint8Array;
  walker: { position: Int16Array; normal: Int8Array; colour: Uint8Array; bone: Uint8Array; weight: Uint8Array; index: Uint16Array; joint: Float32Array; parent: Int8Array };
};

/** Pictures are stored as steps from pixel to pixel; this adds them up again, row by row. */
export function undoSteps(steps: Uint8Array, width: number, into = new Uint8Array(steps.length), at = 0, stride = 1) {
  for (let i = 0, sum = 0; i < steps.length; i++) { sum = i % width ? sum + steps[i] & 255 : steps[i]; into[at + i * stride] = sum; }
  return into;
}

export function readStreet(buffer: ArrayBuffer): Street {
  const length = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Head;
  const part = <T,>(name: string) => { const [kind, at, count] = head.parts[name]; return new KINDS[kind](buffer, 4 + length + at, count) as unknown as T; };
  const wide = head.size * 2, area = new Uint8Array(wide * wide * 4);
  ["areaR", "areaG", "areaB", "areaA"].forEach((name, i) => undoSteps(part<Uint8Array>(name), wide, area, i, 4));
  return {
    centre: head.centre, size: head.size, area, ground: part("ground"), roofs: undoSteps(part<Uint8Array>("roofs"), head.size),
    house: { position: part("housePosition"), face: part("houseFace"), wall: part("houseWall") },
    walker: { position: part("walker_position"), normal: part("walker_normal"), colour: part("walker_colour"), bone: part("walker_bone"), weight: part("walker_weight"), index: part("walker_index"), joint: part("walker_joint"), parent: part("walker_parent") },
  };
}

/** Size of public/stadt/strasse.bin, for the loading bar: servers do not say it for packed files. */
export const STREET_BYTES = 1_503_366;
/** Loads the street and reports how much of the file has arrived (0 to 1). */
export async function loadStreet(url: string, progress: (share: number) => void, signal?: AbortSignal) {
  const answer = await fetch(url, { signal });
  if (!answer.ok || !answer.body) throw new Error(`street ${answer.status}`);
  let seen = 0;
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(chunk, out) { seen += chunk.byteLength; progress(Math.min(1, seen / STREET_BYTES)); out.enqueue(chunk); } });
  return readStreet(await new Response(answer.body.pipeThrough(count).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
