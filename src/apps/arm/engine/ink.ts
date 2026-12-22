import { PIXELS, SIZE } from './readers.ts';

/** Handwriting as a pen leaves it: strokes of points in a unit square, y down. */
export type Stroke = readonly (readonly [number, number])[];

export const MAX_STROKES = 24;
export const MAX_POINTS = 160;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= -0.2 && n <= 1.2;

export function isStrokes(x: unknown): x is Stroke[] {
  return Array.isArray(x) && x.length <= MAX_STROKES && x.every((s) => Array.isArray(s) && s.length > 0 && s.length <= MAX_POINTS && s.every((p) => Array.isArray(p) && p.length === 2 && finite(p[0]) && finite(p[1])));
}

/** Drops points closer than the pen is thick, so a slow hand does not fill the save. */
export function thin(points: Stroke, step = 0.012): Stroke {
  const out: [number, number][] = [];
  for (const [x, y] of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) >= step) out.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
  }
  if (out.length <= MAX_POINTS) return out;
  return Array.from({ length: MAX_POINTS }, (_, i) => out[Math.round((i * (out.length - 1)) / (MAX_POINTS - 1))]);
}

/** Turns the drawing around the middle of the tile, clockwise as seen by the reader. */
export function turn(strokes: readonly Stroke[], degrees: number): Stroke[] {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return strokes.map((line) => line.map(([x, y]) => [0.5 + (x - 0.5) * c - (y - 0.5) * s, 0.5 + (x - 0.5) * s + (y - 0.5) * c] as const));
}

const PEN = 1.25;

function stamp(strokes: readonly Stroke[], scale: number, ox: number, oy: number): Float32Array {
  const img = new Float32Array(PIXELS);
  const reach = PEN + 1;
  for (const line of strokes) {
    for (let i = 0; i < line.length; i += 1) {
      const [px, py] = line[i], [qx, qy] = line[Math.min(i + 1, line.length - 1)];
      const ax = px * scale + ox, ay = py * scale + oy, bx = qx * scale + ox, by = qy * scale + oy;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(SIZE - 1, Math.ceil(Math.max(ax, bx) + reach));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(SIZE - 1, Math.ceil(Math.max(ay, by) + reach));
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const t = len ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
          const v = Math.min(1, Math.max(0, PEN + 0.5 - Math.hypot(x - ax - t * dx, y - ay - t * dy)));
          if (v > img[y * SIZE + x]) img[y * SIZE + x] = v;
        }
      }
    }
  }
  return img;
}

/**
 * The camera's picture of a tile, prepared the way the training pictures were: the ink is scaled
 * into a 20×20 box and its centre of mass is moved to the middle of the 28×28 picture.
 */
export function photograph(strokes: readonly Stroke[]): Float32Array {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const line of strokes) for (const [x, y] of line) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return new Float32Array(PIXELS);
  // a tap leaves a dot: never blow it up to fill the picture
  const scale = (20 - 2 * PEN) / Math.max(x1 - x0, y1 - y0, 0.12);
  const ox = 13.5 - ((x0 + x1) / 2) * scale, oy = 13.5 - ((y0 + y1) / 2) * scale;
  const first = stamp(strokes, scale, ox, oy);
  let mass = 0, mx = 0, my = 0;
  for (let i = 0; i < PIXELS; i += 1) {
    mass += first[i];
    mx += first[i] * (i % SIZE);
    my += first[i] * Math.floor(i / SIZE);
  }
  return stamp(strokes, scale, ox + 13.5 - mx / mass, oy + 13.5 - my / mass);
}

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 14): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });

/** One plain hand for 1…8, for players who would rather not write every tile. */
const SAMPLES: readonly (readonly Stroke[])[] = [
  [[[0.44, 0.3], [0.54, 0.2], [0.52, 0.5], [0.5, 0.82]]],
  [[...arc(0.5, 0.36, 0.19, 0.17, 195, 385), [0.6, 0.56], [0.44, 0.7], [0.3, 0.81], [0.5, 0.79], [0.73, 0.8]]],
  [[...arc(0.48, 0.34, 0.18, 0.15, 205, 440), ...arc(0.47, 0.65, 0.21, 0.17, 285, 510)]],
  [[[0.36, 0.2], [0.33, 0.36], [0.31, 0.52], [0.5, 0.52], [0.72, 0.5]], [[0.63, 0.22], [0.61, 0.5], [0.58, 0.84]]],
  [[[0.68, 0.2], [0.53, 0.2], [0.4, 0.21], [0.37, 0.34], [0.35, 0.46], ...arc(0.48, 0.63, 0.19, 0.18, 235, 500)]],
  [[[0.6, 0.18], [0.47, 0.32], [0.37, 0.5], ...arc(0.49, 0.66, 0.155, 0.15, 180, -190, 18)]],
  [[[0.3, 0.24], [0.5, 0.23], [0.7, 0.22], [0.62, 0.42], [0.53, 0.62], [0.46, 0.83]]],
  [[...arc(0.5, 0.35, 0.145, 0.15, -20, -270, 14), ...arc(0.5, 0.665, 0.175, 0.165, -90, 270, 18), ...arc(0.5, 0.35, 0.145, 0.15, 90, -20, 8)]],
];

/** The sample hand, each `variant` with its own small wobble, slant and size. */
export function sample(digit: number, variant = 0): Stroke[] {
  const n = (k: number) => Math.sin((digit * 12.9 + variant * 78.2 + k * 37.7) * 3.1) * (variant ? 1 : 0.35);
  const slant = n(1) * 0.12, sx = 1 + n(2) * 0.1, sy = 1 + n(3) * 0.06;
  return SAMPLES[digit - 1].map((line, k) =>
    line.map(([x, y], i) => {
      const wob = 0.008 * n(i * 0.31 + k + 5);
      return [0.5 + (x - 0.5) * sx - (y - 0.5) * slant + wob, 0.5 + (y - 0.5) * sy + wob * 0.6] as const;
    })
  );
}
