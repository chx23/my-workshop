/**
 * One cycle of a tone as a string with 96 knots. Between the knots the curve is the band-limited one
 * (every partial a circle can carry), so there is an exact height at every instant, not only at knots.
 */
export const CYCLE_HZ = 250;
export const KNOTS = 96;
/** Points of the finely drawn curve. Every comb used here has a tooth count that divides it. */
export const FINE = 1536;
export const TOP = 0.96;

export type Shape = readonly number[];

const kernel = (() => {
  const k = new Float64Array(FINE);
  k[0] = 1;
  for (let m = 1; m < FINE; m += 1) k[m] = Math.sin((Math.PI * KNOTS * m) / FINE) / (KNOTS * Math.tan((Math.PI * m) / FINE));
  return k;
})();

const curves = new WeakMap<Shape, Float32Array>();
/** The whole curve, `FINE` points over one cycle. */
export function curveOf(shape: Shape): Float32Array {
  let out = curves.get(shape);
  if (out) return out;
  out = new Float32Array(FINE);
  const step = FINE / KNOTS;
  for (let k = 0; k < KNOTS; k += 1) {
    const v = shape[k];
    if (v) for (let m = 0; m < FINE; m += 1) out[m] += v * kernel[(m - k * step + FINE) % FINE];
  }
  curves.set(shape, out);
  return out;
}
export const heightAt = (shape: Shape, at: number) => curveOf(shape)[Math.round((at - Math.floor(at)) * FINE) % FINE];

/* ---------------- ready-made tones ---------------- */

export const TONE_IDS = ['fork', 'clarinet', 'violin', 'voice', 'slide'] as const;
export type ToneId = (typeof TONE_IDS)[number];
export const TONE_NAME: Readonly<Record<ToneId, string>> = { fork: '音叉', clarinet: '单簧管', violin: '小提琴', voice: '人声「啊」', slide: '课件例子' };

const near = (hz: number, peak: number, width: number) => 1 / (1 + ((hz - peak) / width) ** 2);
/** Strength of each partial: synthesised colours, not recordings of the real instruments. */
const PARTIALS: Readonly<Record<Exclude<ToneId, 'slide'>, readonly number[]>> = {
  fork: [1],
  clarinet: [1, 0.04, 0.6, 0.05, 0.36, 0.05, 0.2, 0.04, 0.11, 0.03, 0.06],
  violin: Array.from({ length: 20 }, (_, i) => (1 / (i + 1)) * (0.75 + 0.9 * near((i + 1) * CYCLE_HZ, 1500, 350) + 0.8 * near((i + 1) * CYCLE_HZ, 3000, 500))),
  voice: Array.from({ length: 16 }, (_, i) => {
    const hz = (i + 1) * CYCLE_HZ;
    return (i % 2 ? -1 : 1) * (near(hz, 740, 110) + 0.62 * near(hz, 1180, 130) + 0.26 * near(hz, 2600, 200) + 0.35 / (i + 1));
  }),
};
/** The curve of the course slide (chapter 1, page 38): eight heights a cycle, and back to 0. */
export const SLIDE_HEIGHTS = [0, 1.5, 2, 1.5, 2, 3, 4, 3] as const;
/** What a full-scale string would read on the slide's axis: with 5 bits one step is 0.5, with 4 bits it is 1. */
export const SLIDE_FULL = 8;
const slideCurve = (): Shape => {
  const n = SLIDE_HEIGHTS.length, each = KNOTS / n;
  // the slide draws one hump over the axis, so both ends run on in a straight line
  const at = (i: number) => (i < 0 ? -SLIDE_HEIGHTS[1] : i > n ? -SLIDE_HEIGHTS[n - 1] : SLIDE_HEIGHTS[i % n]);
  return Array.from({ length: KNOTS }, (_, k) => {
    const i = Math.floor(k / each), t = k / each - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return (b + (t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))) / 2) / SLIDE_FULL;
  });
};

const made = new Map<ToneId, Shape>();
export function tone(id: ToneId): Shape {
  const kept = made.get(id);
  if (kept) return kept;
  const s = id === 'slide' ? slideCurve() : played(id);
  made.set(id, s);
  return s;
}
function played(id: Exclude<ToneId, 'slide'>): Shape {
  const raw = Array.from({ length: KNOTS }, (_, k) => PARTIALS[id].reduce((sum, a, i) => sum + a * Math.sin((2 * Math.PI * (i + 1) * k) / KNOTS), 0));
  const top = Math.max(...raw.map(Math.abs));
  return raw.map((v) => (v / top) * 0.9);
}

/* ---------------- pulling the string ---------------- */

const REACH = 0.075;
/** The string is tied at both ends. */
const slack = (u: number) => Math.min(1, u / 0.07) * Math.min(1, (1 - u) / 0.07);
const lobe = (u: number, at: number) => Math.exp(-(((u - at) / REACH) ** 2)) * slack(u);

/** Takes the string at `at` and brings that point to `height`; the rest follows less and less. */
export function pull(shape: Shape, at: number, height: number): Shape {
  const u = Math.min(0.95, Math.max(0.05, at));
  const k = (Math.min(TOP, Math.max(-TOP, height)) - heightAt(shape, u)) / lobe(u, u);
  return shape.map((v, i) => Math.min(TOP, Math.max(-TOP, v + k * lobe(i / KNOTS, u))));
}
export const isShape = (v: unknown): v is Shape => Array.isArray(v) && v.length === KNOTS && v.every((x) => typeof x === 'number' && Math.abs(x) <= 1);

/** The loudest cycle's worth of a recording, starting where it crosses zero, as a string. */
export function excerpt(samples: Float32Array, rate: number): Shape {
  const len = Math.round(rate / CYCLE_HZ);
  let best = 0, loud = -1;
  for (let from = 0; from + len * 2 < samples.length; from += len) {
    let e = 0;
    for (let i = 0; i < len; i += 1) e += samples[from + i] ** 2;
    if (e > loud) (loud = e), (best = from);
  }
  for (let i = best; i < best + len; i += 1) if (samples[i] <= 0 && samples[i + 1] > 0) {
    best = i;
    break;
  }
  const read = (x: number) => {
    const i = Math.floor(x);
    return (samples[i] ?? 0) * (1 - x + i) + (samples[i + 1] ?? 0) * (x - i);
  };
  const raw = Array.from({ length: KNOTS }, (_, k) => read(best + (k / KNOTS) * len));
  // the two ends of a cut-out piece rarely meet: lean it until they do
  const gap = read(best + len) - raw[0];
  const level = raw.map((v, k) => v - raw[0] - gap * (k / KNOTS));
  const top = Math.max(1e-6, ...level.map(Math.abs));
  return level.map((v) => (v / top) * 0.9);
}
