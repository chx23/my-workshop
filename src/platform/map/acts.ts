import type { WorldId } from '../contracts.ts';
import { rng } from '../three/textures.ts';
import { WORLD_SHAPES, type ShapeId } from './shapes.ts';

/**
 * The home page is a living chip that runs through six acts, endlessly and a little differently
 * on every visit (each visit gets its own seed: inspection order, act lengths, emblem order):
 *
 *   power   上电      a power-on wave sweeps the die; the swarm draws world emblems
 *   flood   数据洪流   every rail carries traffic; the swarm churns faster
 *   layers  分层透视   the blocks lift apart, revealing the routing beneath
 *   micro   微观探索   the camera inspects individual logic islands
 *   seal    重组       the package closes around the die
 *   night   夜间低功耗 lights down, only finished worlds glow, a clock heartbeat; the swarm
 *                      disperses into a drifting flock
 *
 * Pure functions of (seed, elapsed seconds) so the schedule is unit-tested.
 */
export type ActId = 'power' | 'flood' | 'layers' | 'micro' | 'seal' | 'night';
export const ACTS: readonly ActId[] = ['power', 'flood', 'layers', 'micro', 'seal', 'night'];
export const ACT_NAMES: Record<ActId, string> = { power: '上电', flood: '运算', layers: '拆解', micro: '微观探索', seal: '重组', night: '静息' };

/** Seconds the swarm holds each emblem (morph included). */
export const SHAPE_SECONDS = 9;
/** Opening: a single bit glows, then bursts into the first emblem. */
export const BANG_SECONDS = 3.2;

export interface Timeline {
  readonly seed: number;
  /** Rotation of ACTS the visit starts from. */
  readonly firstAct: number;
  /** Length of each act in seconds, in play order (cycle repeats). */
  readonly actSeconds: readonly number[];
  /** Emblem order for this visit. */
  readonly shapes: readonly WorldId[];
}

export function makeTimeline(seed: number): Timeline {
  const r = rng(seed);
  const firstAct = 0; // start at the electrical contact on every new visit
  const actSeconds = ACTS.map((_, i) => Math.round(21 + r() * 6 + (i === 3 ? 6 : 0)));
  const shapes = [...WORLD_SHAPES];
  for (let i = shapes.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [shapes[i], shapes[j]] = [shapes[j], shapes[i]];
  }
  return { seed, firstAct, actSeconds, shapes };
}

export interface Moment {
  readonly act: ActId;
  /** 0..1 progress through the current act. */
  readonly actT: number;
  /** Index of the act since the visit started (0, 1, 2, …). */
  readonly actIndex: number;
  /** What the swarm is drawing. */
  readonly shape: ShapeId;
  /** World whose emblem is up (null while the swarm is a flock or the seed). */
  readonly featured: WorldId | null;
  /** Index of the emblem since the visit started (changes trigger a morph). */
  readonly shapeIndex: number;
}

export function momentAt(tl: Timeline, seconds: number): Moment {
  const t = Math.max(0, seconds);
  if (t < BANG_SECONDS) {
    return { act: ACTS[tl.firstAct], actT: 0, actIndex: 0, shape: t < BANG_SECONDS * 0.35 ? 'seed' : 'cloud', featured: null, shapeIndex: -1 };
  }
  const cycle = tl.actSeconds.reduce((a, b) => a + b, 0);
  let rem = t % cycle;
  const laps = Math.floor(t / cycle);
  let k = 0;
  // acts are played starting from firstAct; actSeconds is indexed by play position
  while (rem >= tl.actSeconds[k]) {
    rem -= tl.actSeconds[k];
    k += 1;
  }
  const act = ACTS[(tl.firstAct + k) % ACTS.length];
  const actT = rem / tl.actSeconds[k];
  const shapeIndex = Math.floor((t - BANG_SECONDS) / SHAPE_SECONDS);
  if (act === 'night') return { act, actT, actIndex: laps * ACTS.length + k, shape: 'cloud', featured: null, shapeIndex };
  const featured = tl.shapes[shapeIndex % tl.shapes.length];
  return { act, actT, actIndex: laps * ACTS.length + k, shape: featured, featured, shapeIndex };
}
