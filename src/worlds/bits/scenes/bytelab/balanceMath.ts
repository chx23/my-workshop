/** Pure geometry of the balance: where every one of the 255 unit cubes rests. */

export const CUBE = 0.19;
export const CUBES = 255;

/** Which switch a cube belongs to: cube 0 → bit 0, cubes 1–2 → bit 1, 3–6 → bit 2 … */
export function bitOfCube(i: number): number {
  return 31 - Math.clz32(i + 1);
}

/** Resting place in the tray behind its switch: at most 4 × 4 on the ground, then upwards. */
export function trayCell(i: number): readonly [number, number, number] {
  const bit = bitOfCube(i);
  const k = i + 1 - (1 << bit);
  const wide = Math.min(4, 1 << Math.ceil(bit / 2));
  const deep = Math.min(4, 1 << Math.floor(bit / 2));
  const layer = Math.floor(k / (wide * deep));
  const r = k % (wide * deep);
  return [(r % wide) - (wide - 1) / 2, layer, Math.floor(r / wide) - (deep - 1) / 2];
}

/**
 * Place in the pan, 8 × 8 per layer. The biggest groups lie at the bottom, so the pile always
 * stands on itself; −1 while the cube's switch is off.
 */
export function panSlot(i: number, pattern: number): number {
  const bit = bitOfCube(i);
  if (((pattern >> bit) & 1) === 0) return -1;
  const above = pattern & ~((2 << bit) - 1);
  return above + (i + 1 - (1 << bit));
}

export function panCell(slot: number): readonly [number, number, number] {
  const r = slot % 64;
  // spiral-free fill from the middle outwards keeps a small pile centred
  const [x, z] = CENTRED[r];
  return [x, Math.floor(slot / 64), z];
}

const CENTRED: readonly (readonly [number, number])[] = Array.from({ length: 64 }, (_, k) => [(k % 8) - 3.5, Math.floor(k / 8) - 3.5] as const).sort(
  (a, b) => Math.max(Math.abs(a[0]), Math.abs(a[1])) - Math.max(Math.abs(b[0]), Math.abs(b[1])) || a[1] - b[1] || a[0] - b[0]
);

/** Beam angle for a difference (left minus right). One unit is already visible, big ones saturate. */
export function beamAngle(diff: number): number {
  if (diff === 0) return 0;
  const d = Math.abs(diff);
  return Math.sign(diff) * (0.022 + 0.128 * (1 - Math.exp(-d / 28)));
}

export function sumText(pattern: number): string {
  const parts = [128, 64, 32, 16, 8, 4, 2, 1].filter((w) => pattern & w);
  return parts.length ? parts.join(' + ') : '全部关着';
}
