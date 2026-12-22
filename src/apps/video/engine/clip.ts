import { blank, pack, unpack, headOf, type Kind, type Packed } from './codec.ts';
import { movie, PIXELS, type Picture } from './movie.ts';

/**
 * A run of pictures with a kind for each: what depends on what, in which order they travel, the
 * bytes they become, and what the receiver shows when some of them never arrive.
 */
export type Plan = readonly Kind[];
export const planOf = (text: string): Plan => [...text] as Kind[];

/** The first picture has nothing before it, the last nothing after it. */
export const allowed = (i: number, length: number, kind: Kind) => (i === 0 ? kind === 'I' : i < length - 1 || kind !== 'B');

/** The pictures `i` is compared with, by place. Only I and P pictures are ever used as references. */
export function references(plan: Plan, i: number): readonly number[] {
  if (plan[i] === 'I') return [];
  let a = i - 1, b = i + 1;
  while (plan[a] === 'B') a -= 1;
  if (plan[i] === 'P') return [a];
  while (plan[b] === 'B') b += 1;
  return [a, b];
}
/** B pictures wait until the reference behind them has arrived. */
export function travelOrder(plan: Plan): readonly number[] {
  const out: number[] = [], waiting: number[] = [];
  plan.forEach((kind, i) => {
    if (kind === 'B') waiting.push(i);
    else out.push(i, ...waiting.splice(0));
  });
  return out;
}
/** Everything that must be unpacked before picture `i` can be shown, itself included, in travelling order. */
export function needed(plan: Plan, i: number): readonly number[] {
  const all = new Set<number>(), visit = (k: number) => {
    if (all.has(k)) return;
    all.add(k);
    references(plan, k).forEach(visit);
  };
  visit(i);
  return travelOrder(plan).filter((k) => all.has(k));
}
/** All pictures that lean on picture `i`, directly or not. */
export const leaning = (plan: Plan, i: number): readonly number[] => plan.map((_, k) => k).filter((k) => k !== i && needed(plan, k).includes(i));
/** The longest wait after a jump to any place: pictures to unpack before that place can be shown. */
export const longestWait = (plan: Plan) => Math.max(...plan.map((_, i) => needed(plan, i).length));

export interface Clip {
  readonly plan: Plan;
  readonly slack: number;
  /** By place in the film. */
  readonly frames: readonly Packed[];
  /** What is stored: every picture with its length in front, in travelling order. */
  readonly stream: Uint8Array;
  /** Bytes of each picture in the stream, the two of its length included. */
  readonly sizes: readonly number[];
}
const PREFIX = 2;

/* A picture is packed again only when it, or something it leans on, has changed. */
const kept = new Map<string, Packed>();
const KEEP = 900;
function packed(key: string, make: () => Packed): Packed {
  const had = kept.get(key);
  if (had) return had;
  if (kept.size > KEEP) kept.clear();
  const made = make();
  kept.set(key, made);
  return made;
}

/** Packs pictures `from … from + plan.length − 1` of the film. */
export function packClip(plan: Plan, slack: number, from = 0): Clip {
  const film = movie(), keys: string[] = [], frames: Packed[] = [];
  const order = travelOrder(plan);
  for (const i of order) {
    const refs = references(plan, i), [a, b] = refs.map((r) => frames[r].picture);
    keys[i] = `${plan[i]}${from + i}${refs.length ? `(${refs.map((r) => keys[r]).join()})` : `/${slack}`}`;
    frames[i] = packed(`${i}:${keys[i]}`, () => pack(plan[i], i, film[from + i], a ?? blank(), b ?? a ?? blank(), slack));
  }
  const sizes = frames.map((f) => f.bytes.length + PREFIX), stream = new Uint8Array(sizes.reduce((s, n) => s + n, 0));
  let at = 0;
  for (const i of order) {
    const { bytes } = frames[i];
    stream.set([bytes.length >> 8, bytes.length & 255], at);
    stream.set(bytes, at + PREFIX);
    at += PREFIX + bytes.length;
  }
  return { plan, slack, frames, stream, sizes };
}

/** Cuts a stream back into its pictures, without the ones that were lost on the way. */
export function parcels(stream: Uint8Array, lost: readonly number[] = []): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at < stream.length; ) {
    const n = (stream[at] << 8) | stream[at + 1];
    const one = stream.subarray(at + PREFIX, at + PREFIX + n);
    if (!lost.includes(headOf(one).number)) out.push(one);
    at += PREFIX + n;
  }
  return out;
}

/**
 * The receiver. When a picture is missing, the last reference it has takes its place, in the film
 * and as a reference for others. The differences that follow are then added to the wrong picture.
 */
export function show(arrived: readonly Uint8Array[], length: number): Picture[] {
  const out: Picture[] = [], anchor: (Picture | undefined)[] = [];
  const heads = arrived.map(headOf);
  const before = (n: number) => {
    let k = n - 1;
    while (k >= 0 && !anchor[k]) k -= 1;
    return anchor[k] ?? blank();
  };
  /** A B picture travels right behind the reference it waits for, so no other later one can be here yet. */
  const after = (n: number) => {
    let k = n + 1;
    while (k < length && !anchor[k]) k += 1;
    return anchor[k] ?? before(n);
  };
  heads.forEach((h, i) => {
    const picture = unpack(arrived[i], before(h.number), after(h.number));
    out[h.number] = picture;
    if (h.kind !== 'B') anchor[h.number] = picture;
  });
  for (let n = 0; n < length; n += 1) out[n] ??= before(n);
  return out;
}

export interface Showing {
  readonly pictures: readonly Picture[];
  /** Pixels of each picture that differ from what a complete delivery shows. */
  readonly wrong: readonly number[];
}
export function showClip(clip: Clip, lost: readonly number[]): Showing {
  const good = clip.frames.map((f) => f.picture);
  if (!lost.length) return { pictures: show(parcels(clip.stream), clip.plan.length), wrong: good.map(() => 0) };
  const pictures = show(parcels(clip.stream, lost), clip.plan.length);
  return { pictures, wrong: pictures.map((p, i) => { let n = 0; for (let k = 0; k < PIXELS; k += 1) if (p[k] !== good[i][k]) n += 1; return n; }) };
}
/** The largest difference between two pictures, in grey levels. */
export function farthest(a: Picture, b: Picture): number {
  let most = 0;
  for (let p = 0; p < PIXELS; p += 1) most = Math.max(most, Math.abs(a[p] - b[p]));
  return most;
}
