/**
 * One second of film, 25 pictures of 96 × 72 grey pixels, drawn by arithmetic alone so that every
 * machine gets the same bytes. A boy rides past a fence, as on the course slide about relative
 * encoding; at the cut the picture changes to a house in the evening. In both shots only a small
 * part moves: the rider, and later the lamplight, two moths, the smoke and the tail of a cat.
 */
export const W = 96;
export const H = 72;
export const PIXELS = W * H;
export const FRAMES = 25;
/** First picture of the second shot, counted from 0. */
export const CUT = 15;
/** Bits for one grey value. */
export const DEPTH = 8;

export type Picture = Uint8Array;

/** Width × height × bits ÷ 8, times the number of pictures. */
export const rawBytes = (pictures: number, width = W, height = H, bits = DEPTH) => (width * height * bits * pictures) / 8;
/** One second of colour film at the size of today's screens: three bytes for each pixel. */
export const FULL_HD_SECOND = rawBytes(25, 1920, 1080, 24);

/* ---------------- a very small painter ---------------- */

type Canvas = Float32Array;
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** A fixed grain for every place: grass and plaster that never move. */
function grain(x: number, y: number, seed = 1): number {
  let h = Math.imul(x + 374, 374761393) ^ Math.imul(y + 91, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Grain at a coarser scale, blended between its corners. */
function clouds(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(grain(i, j, seed), grain(i + 1, j, seed), u), mix(grain(i, j + 1, seed), grain(i + 1, j + 1, seed), u), v);
}

/** Paints where `depth` (distance to the edge, positive inside) says so, half a pixel soft. */
function fill(c: Canvas, box: readonly [number, number, number, number], tone: number | ((x: number, y: number) => number), depth: (x: number, y: number) => number) {
  const x0 = Math.max(0, Math.floor(box[0] - 1)), y0 = Math.max(0, Math.floor(box[1] - 1));
  const x1 = Math.min(W - 1, Math.ceil(box[2] + 1)), y1 = Math.min(H - 1, Math.ceil(box[3] + 1));
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
    const k = clamp(depth(x + 0.5, y + 0.5) + 0.5, 0, 1);
    if (k > 0) c[y * W + x] = mix(c[y * W + x], typeof tone === 'number' ? tone : tone(x, y), k);
  }
}
type P2 = readonly [number, number];
/** A line with round ends that may grow thinner towards its second end. */
function limb(c: Canvas, a: P2, b: P2, r0: number, tone: number, r1 = r0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy || 1, r = Math.max(r0, r1);
  fill(c, [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r], tone, (x, y) => {
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / len, 0, 1);
    return mix(r0, r1, t) - Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  });
}
const disc = (c: Canvas, [x, y]: P2, r: number, tone: number) => limb(c, [x, y], [x, y], r, tone);
const ring = (c: Canvas, [x, y]: P2, r: number, wire: number, tone: number) => fill(c, [x - r - wire, y - r - wire, x + r + wire, y + r + wire], tone, (px, py) => wire - Math.abs(Math.hypot(px - x, py - y) - r));
const slab = (c: Canvas, x0: number, y0: number, x1: number, y1: number, tone: number | ((x: number, y: number) => number)) => fill(c, [x0, y0, x1, y1], tone, (x, y) => Math.min(x - x0, x1 - x, y - y0, y1 - y));
/** Convex outline, corners in clockwise order on the screen. */
function shape(c: Canvas, at: readonly P2[], tone: number | ((x: number, y: number) => number)) {
  const xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
  fill(c, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], tone, (x, y) => {
    let d = Infinity;
    at.forEach((p, i) => {
      const q = at[(i + 1) % at.length], ex = q[0] - p[0], ey = q[1] - p[1];
      d = Math.min(d, ((x - p[0]) * -ey + (y - p[1]) * ex) / Math.hypot(ex, ey));
    });
    return d;
  });
}
/** The joint of a leg or an arm: two bones of given length between two points. */
function joint(a: P2, b: P2, l1: number, l2: number, side: 1 | -1): P2 {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-3);
  const u = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - u * u)) * side;
  return [a[0] + (dx / d) * u - (dy / d) * h, a[1] + (dy / d) * u + (dx / d) * h];
}

/* ---------------- first shot: past the fence ---------------- */

const GROUND = 58;
function lane(): Canvas {
  const c = new Float32Array(PIXELS);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const sky = mix(168, 226, y / 34) + 26 * smooth(0.5, 0.8, clouds(x / 15, y / 6, 3)) - 6;
    c[y * W + x] = sky;
  }
  // hills and a row of trees far away
  fill(c, [0, 18, W, H], (x, y) => 142 + 12 * clouds(x / 4, y / 3, 5), (x, y) => y - (30 - 5 * Math.sin(x / 17 + 0.8) - 2 * Math.sin(x / 6)));
  for (let i = 0; i < 9; i += 1) {
    const x = 4 + i * 11.6, r = 5 + 3 * grain(i, 2, 7);
    fill(c, [x - r, 20, x + r, 40], (px, py) => 88 + 34 * grain(px, py, 8), (px, py) => r - Math.hypot(px - x, (py - 33) * 1.05));
  }
  // the hedge behind the fence
  fill(c, [0, 34, W, GROUND], (x, y) => 60 + 46 * grain(x, y, 11) + 26 * clouds(x / 5, y / 4, 12), (x, y) => y - (38 - 2.4 * clouds(x / 4, 1, 13)));
  // posts and rails
  for (const y of [43, 50]) slab(c, 0, y, W, y + 2.2, (x) => 206 - 18 * grain(x >> 2, y, 14));
  for (let x = 3; x < W; x += 12) {
    slab(c, x, 37.5, x + 3.2, GROUND + 1, (px, y) => 226 - 26 * grain(px, y, 15));
    slab(c, x + 3.2, 40, x + 4, GROUND + 1, 70);
  }
  // grass, then the road
  fill(c, [0, GROUND - 1, W, H], (x, y) => 96 + 62 * grain(x, y, 16), (x, y) => y - (GROUND - 0.6 - 1.6 * grain(x, 0, 17)));
  fill(c, [0, 61, W, H], (x, y) => 150 + 20 * grain(x, y, 18) - (y - 61) * 1.6, (_, y) => y - 61.4);
  return c;
}

/** The rider with his back wheel at x. Everything that turns, turns by the way he has come. */
function rider(c: Canvas, x: number) {
  const R = 7.2, road = 66.4, turn = x / R, hub: P2 = [x, road - R], front: P2 = [x + 21, road - R];
  // his shadow on the road
  fill(c, [x - 8, road - 1, x + 30, road + 3], 84, (px, py) => 1.6 - Math.hypot((px - x - 10.5) / 12, (py - road - 0.6) * 1) * 1.6);
  for (const [cx, cy] of [hub, front]) {
    ring(c, [cx, cy], R - 0.5, 0.95, 22);
    for (let k = 0; k < 3; k += 1) {
      const a = turn + (k * Math.PI) / 3, dx = Math.cos(a) * (R - 1), dy = Math.sin(a) * (R - 1);
      limb(c, [cx - dx, cy - dy], [cx + dx, cy + dy], 0.28, 60);
    }
    disc(c, [cx, cy], 1.1, 30);
  }
  const crank: P2 = [x + 9, road - R + 0.6], seat: P2 = [x + 6.4, road - 17.6], bar: P2 = [x + 17.4, road - 19];
  const pedal = turn * 0.62 + 0.6;
  const foot = (a: number): P2 => [crank[0] + 3.6 * Math.cos(a), crank[1] + 3.6 * Math.sin(a)];
  const hip: P2 = [x + 6.6, road - 20], neck: P2 = [x + 11.8, road - 31.4];
  const leg = (a: number, tone: number, shoe: number) => {
    const f = foot(a), ankle: P2 = [f[0] - 0.4, f[1] - 1.4], knee = joint(hip, ankle, 9.6, 9.6, -1);
    limb(c, hip, knee, 2.5, tone, 2.0);
    limb(c, knee, ankle, 1.9, tone, 1.3);
    limb(c, [f[0] - 1, f[1] - 0.5], [f[0] + 2.4, f[1] - 0.1], 1.2, shoe);
  };
  leg(pedal + Math.PI, 52, 26);
  // frame
  for (const [a, b] of [[hub, crank], [crank, seat], [hub, seat], [crank, [x + 16.6, road - 16]], [seat, [x + 16.6, road - 16]]] as const) limb(c, a, b, 0.85, 238);
  limb(c, front, bar, 0.95, 232);
  limb(c, [bar[0] - 2.2, bar[1] - 0.6], [bar[0] + 1.6, bar[1] - 1], 0.8, 30);
  limb(c, [seat[0] - 2.4, seat[1] - 1], [seat[0] + 2.6, seat[1] - 0.6], 1.1, 24);
  leg(pedal, 78, 20);
  // back, scarf in the wind, arm, head with a white cap
  const flap = Math.sin(turn * 1.3);
  limb(c, hip, neck, 3.5, 34, 3.1);
  limb(c, [neck[0] - 1, neck[1] + 0.2], [neck[0] - 8, neck[1] + 0.6 + 1.6 * flap], 1.25, 240, 0.8);
  limb(c, [neck[0] - 8, neck[1] + 0.6 + 1.6 * flap], [neck[0] - 12.6, neck[1] - 0.4 - 2 * flap], 0.9, 232, 0.5);
  const elbow = joint([neck[0] + 0.4, neck[1] + 2.6], [bar[0], bar[1] - 1.4], 7.4, 6.6, -1);
  limb(c, [neck[0] + 0.4, neck[1] + 2.6], elbow, 1.8, 58, 1.5);
  limb(c, elbow, [bar[0], bar[1] - 1.4], 1.4, 58, 1.1);
  const head: P2 = [neck[0] + 2.6, neck[1] - 5.2];
  disc(c, head, 3.9, 196);
  fill(c, [head[0] - 5, head[1] - 5, head[0] + 8, head[1]], 248, (px, py) => Math.min(4.3 - Math.hypot(px - head[0] + 0.3, py - head[1] + 0.2), head[1] - 0.6 - py));
  limb(c, [head[0] + 2, head[1] - 0.8], [head[0] + 6, head[1] - 0.4], 0.75, 250);
  disc(c, [head[0] + 2.2, head[1] + 0.9], 0.6, 40);
}

/* ---------------- second shot: the lamp at home ---------------- */

const LAMP: P2 = [29, 28];
function evening(): Canvas {
  const c = new Float32Array(PIXELS);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) c[y * W + x] = 44 + 74 * smooth(4, 50, y) + 22 * smooth(0.45, 0.9, clouds(x / 18, y / 5, 21)) + 3 * grain(x, y, 20);
  for (let i = 0; i < 18; i += 1) disc(c, [grain(i, 1, 22) * W, grain(i, 2, 22) * 20], 0.35 + 0.45 * grain(i, 3, 22), 190);
  fill(c, [3, 3, 19, 19], 236, (x, y) => Math.min(5.6 - Math.hypot(x - 11, y - 11), Math.hypot(x - 14.6, y - 9.4) - 5));
  fill(c, [0, 38, W, H], (x, y) => 40 + 18 * grain(x, y, 24), (x, y) => y - (47 - 4 * Math.sin(x / 14 + 2.2)));
  // the house: wall of boards, roof of slates, chimney, door, a window that is lit already
  slab(c, 47, 30, 89, 62, (x, y) => 92 + (Math.floor(y) % 4 === 0 ? -30 : 0) + 14 * grain(x >> 1, y, 25));
  slab(c, 76, 9, 82, 20, (x, y) => 66 + 26 * grain(x >> 1, y >> 1, 27));
  slab(c, 75, 8, 83, 10, 96);
  shape(c, [[42, 32], [54, 15], [81, 15], [94, 32]], (x, y) => 50 + ((y >> 1) % 2 ? 12 : 0) + 18 * grain((x + (y >> 1) * 2) >> 2, y >> 1, 26));
  slab(c, 73, 41, 84, 62, 34);
  slab(c, 74.4, 42.6, 82.6, 62, (x, y) => 66 + 8 * grain(x, y >> 3, 30));
  disc(c, [81, 53], 0.7, 170);
  slab(c, 52, 36, 66, 48, 40);
  slab(c, 53.2, 37.2, 64.8, 46.8, (x, y) => 232 - 34 * smooth(36, 50, y) - 10 * grain(x, y, 31));
  slab(c, 58.5, 37, 59.5, 47, 60);
  slab(c, 53, 41.4, 65, 42.4, 60);
  // path, a lamp post and the bicycle against the wall
  fill(c, [0, 60, W, H], (x, y) => 58 + 34 * grain(x, y, 28), (_, y) => y - 61);
  shape(c, [[73, 62], [84, 62], [92, 72], [58, 72]], (x, y) => 104 + 22 * grain(x, y, 29));
  limb(c, [LAMP[0], LAMP[1] + 5], [LAMP[0], 63], 0.9, 20, 1.3);
  limb(c, [LAMP[0] - 3, 63], [LAMP[0] + 3, 63], 1.2, 20);
  shape(c, [[LAMP[0] - 4, LAMP[1] - 3.8], [LAMP[0], LAMP[1] - 7.6], [LAMP[0] + 4, LAMP[1] - 3.8]], 22);
  slab(c, LAMP[0] - 3, LAMP[1] + 4, LAMP[0] + 3, LAMP[1] + 5.6, 22);
  for (const x of [49, 63]) {
    ring(c, [x, 57.4], 4.9, 0.8, 18);
    disc(c, [x, 57.4], 0.9, 20);
  }
  for (const [a, b] of [[[49, 57.4], [55, 57.8]], [[55, 57.8], [53.4, 50]], [[49, 57.4], [53.4, 50]], [[55, 57.8], [60.6, 51]], [[53.4, 50], [60.6, 51]], [[63, 57.4], [60.4, 49.4]]] as const) limb(c, a, b, 0.7, 226);
  return c;
}
/** What the lamp adds to each place, the few places near it where its flicker shows, and its glass. */
function glow(): { readonly light: Float32Array; readonly near: Float32Array; readonly bulb: Float32Array } {
  const light = new Float32Array(PIXELS), near = new Float32Array(PIXELS), bulb = new Float32Array(PIXELS);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const d = Math.hypot(x + 0.5 - LAMP[0], (y + 0.5 - LAMP[1]) * 1.06);
    light[y * W + x] = d > 44 ? 0 : 96 * (1 - d / 44) ** 1.4;
    near[y * W + x] = clamp(1 - d / 14, 0, 1);
  }
  slab(bulb, LAMP[0] - 2.8, LAMP[1] - 3.8, LAMP[0] + 2.8, LAMP[1] + 4, 1);
  return { light, near, bulb };
}
/** Two moths circle the lamp. */
function moths(c: Canvas, t: number) {
  for (const [r, speed, from] of [[8.4, 0.62, 0.4], [11.6, -0.47, 2.9]] as const) {
    const a = from + t * speed, x = LAMP[0] + r * Math.cos(a), y = LAMP[1] + r * 0.72 * Math.sin(a), wing = 0.9 + 0.7 * Math.sin(t * 2.4 + from);
    for (const side of [-1, 1]) limb(c, [x, y], [x + 1.7 * side, y - wing], 0.75, 246, 0.45);
  }
}
/** Smoke leaves the chimney in three puffs that rise and grow thin. */
function smoke(c: Canvas, t: number) {
  for (let i = 0; i < 3; i += 1) {
    const up = (i + (t % 9) / 9) / 3;
    fill(c, [70, 0, 94, 9], (x, y) => mix(c[y * W + x], 150, 0.55 * (1 - up)), (x, y) => 1.4 + 2 * up - Math.hypot(x - 79 - 7 * up * up, y - 7.4 + 8 * up));
  }
}
/** A cat on the ridge of the roof; only its tail moves. */
function cat(c: Canvas, t: number) {
  const x = 65, y = 13.4, up = 1.8 * Math.sin(t * 0.9);
  limb(c, [x - 0.6, y - 0.4], [x + 0.6, y - 4], 2.5, 14, 1.5);
  disc(c, [x + 1.2, y - 6], 2, 14);
  limb(c, [x - 0.1, y - 7.2], [x - 0.5, y - 9], 0.6, 14, 0.4);
  limb(c, [x + 2.4, y - 7.2], [x + 2.9, y - 9], 0.6, 14, 0.4);
  limb(c, [x - 2, y + 1], [x - 6.4, y + 0.8], 0.8, 14);
  limb(c, [x - 6.4, y + 0.8], [x - 9.4, y - 1.6 - up], 0.8, 14, 0.6);
}

/* ---------------- the film ---------------- */

const bytes = (c: Canvas): Picture => Uint8Array.from(c, (v) => Math.round(clamp(v, 0, 255)));

let film: readonly Picture[] | null = null;
export function movie(): readonly Picture[] {
  if (film) return film;
  const day = lane(), dusk = evening(), { light, near, bulb } = glow();
  return (film = Array.from({ length: FRAMES }, (_, i) => {
    if (i < CUT) {
      const c = day.slice();
      rider(c, 6 + i * 4.1);
      return bytes(c);
    }
    // the lamp has long been on: it only flickers a little, close to its glass
    const t = i - CUT, flicker = Math.sin(t * 1.9), c = dusk.slice();
    smoke(c, t);
    cat(c, t);
    for (let p = 0; p < PIXELS; p += 1) c[p] = mix(c[p] + light[p] * (0.35 + c[p] / 160) + 12 * flicker * near[p], 240 + 12 * flicker, bulb[p]);
    moths(c, t);
    return bytes(c);
  }));
}

/** How many pixels of picture `i` differ from the picture before. Before the first there is none. */
export function changed(i: number): number {
  if (i < 1) return 0;
  const now = movie()[i], before = movie()[i - 1];
  let n = 0;
  for (let p = 0; p < PIXELS; p += 1) if (now[p] !== before[p]) n += 1;
  return n;
}
