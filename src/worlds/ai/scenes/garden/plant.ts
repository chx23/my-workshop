import * as THREE from 'three';
import { COURSE_START, manhattan, type Board } from '../../engine/search/puzzle.ts';
import { firstDeviation, runSearch, type SearchNode, type SearchRun } from '../../engine/search/treeSearch.ts';
import { recommendedMove, winRate, type MctsState } from '../../engine/search/mcts.ts';
import { I01_START, manualTree, referenceOrder, runOf, type I01State } from '../../levels/I01.runtime.ts';
import { lastRun, runConfig, type I02Config, type I02State } from '../../levels/I02.runtime.ts';
import { PREGROWN, mctsRun, pregrown, replayLog, type I03State } from '../../levels/I03.runtime.ts';
import { anglesOnMap, fanAngles, nodeSize } from './fan.ts';
import { arcAt } from './layout.ts';
import type { PlaqueTone } from './Plaques.tsx';
import type { Twig } from './Tree.tsx';

/** Turns what the engines found into branches on the fan. No React here: the unit tests read it too. */

export interface Growth {
  readonly twigs: readonly Twig[];
  readonly seed: string;
  readonly pace: number;
  readonly nodes: readonly { readonly parent: number | null; readonly depth: number }[];
  /** Tone of each node while the tree is small enough to carry plaques. */
  readonly tones?: readonly PlaqueTone[];
}

const c = (hex: string) => new THREE.Color(hex);
const COLORS = {
  open: c('#f3ead6'), done: c('#c6b592'), path: c('#ffc04d'), wrong: c('#ef7f6a'), dry: c('#7f8aa0'),
  bark: c('#c08a52'), gold: c('#f0b64a'), dryBark: c('#59657e'), wrongBark: c('#c8604c'),
};

export const PLAQUES = 26;
/** Arcs on the wheel while growing by hand: seven steps of breadth reach three deep, six of depth reach five. */
export const HAND_DEPTH = { bfs: 4, dfs: 6 } as const;

/** The hand-grown tree of the first act. */
export function manualGrowth(s: I01State, mode: 'bfs' | 'dfs'): Growth & { readonly search: readonly SearchNode[] } {
  const tree = manualTree(s, mode);
  const picks = mode === 'bfs' ? s.bfsPicks : s.dfsPicks;
  const dev = firstDeviation(picks, referenceOrder(mode));
  const strayed = new Set(dev < 0 ? [] : picks.slice(dev));
  const tones = tree.nodes.map((n): PlaqueTone => (strayed.has(n.id) ? 'wrong' : n.expandedAt === null ? 'open' : 'done'));
  const g = plain(tree.nodes, HAND_DEPTH[mode], `hand-${mode}`, 0.92);
  return { ...g, twigs: g.twigs.map((t) => ({ ...t, bare: true, girth: 0.05 })), tones, search: tree.nodes };
}

function plain(nodes: readonly SearchNode[], depth: number, seed: string, max: number, path: ReadonlySet<number> = new Set()): Growth {
  const ring = arcAt(depth);
  const angles = fanAngles(nodes);
  const size = nodeSize(nodes, angles, ring, max);
  return {
    seed,
    pace: Math.max(14, nodes.length / 3.4),
    nodes,
    twigs: nodes.map((n, i) => ({
      parent: n.parent,
      angle: angles[i],
      radius: ring(n.depth),
      size: path.has(i) ? Math.max(size, Math.min(0.24, max)) : size,
      girth: path.has(i) ? 0.055 : Math.min(0.04, 0.008 + size * 0.05),
      node: path.has(i) ? COLORS.path : n.expandedAt === null ? COLORS.open : COLORS.done,
      bark: path.has(i) ? COLORS.gold : COLORS.bark,
      turn: n.bornAt,
    })),
  };
}

export function deepest(nodes: readonly { readonly depth: number }[]): number {
  let d = 0;
  for (const n of nodes) d = Math.max(d, n.depth);
  return d;
}

/** One blind run, laid out on its own. */
export function runGrowth(run: SearchRun, seed: string): Growth {
  return { ...plain(run.nodes, deepest(run.nodes), seed, 0.3, new Set(run.path)), pace: Math.max(20, run.order.length / 3.2) };
}

const maps = new Map<string, { readonly run: SearchRun; readonly at: ReadonlyMap<string, number> }>();
/** Every state the blind search meets, and its place on the fan. The guided trees stand on this map. */
export function canopy(which: 'course' | 'hard') {
  let m = maps.get(which);
  if (!m) {
    const run = which === 'course' ? runSearch(COURSE_START, 'bfs') : runConfig({ heuristic: 'none', mode: 'astar' });
    const angles = fanAngles(run.nodes);
    maps.set(which, (m = { run, at: new Map(run.nodes.map((n, i) => [n.key, angles[i]])) }));
  }
  return m;
}

export function canopyGrowth(which: 'course' | 'hard', depth: number, dry: boolean): Growth {
  const { run, at } = canopy(which);
  const ring = arcAt(depth);
  const path = new Set(dry ? [] : run.path);
  const angles = run.nodes.map((n) => at.get(n.key)!);
  const size = nodeSize(run.nodes, angles, ring, 0.2, 0.045);
  return {
    seed: `canopy-${which}`,
    pace: run.nodes.length / 3.2,
    nodes: run.nodes,
    twigs: run.nodes.map((n, i) => ({
      parent: n.parent,
      angle: angles[i],
      radius: ring(n.depth),
      size: path.has(i) ? 0.2 : size,
      girth: path.has(i) ? 0.05 : 0.008 + size * 0.05,
      node: path.has(i) ? COLORS.path : dry ? COLORS.dry : COLORS.done,
      bark: path.has(i) ? COLORS.gold : dry ? COLORS.dryBark : COLORS.bark,
      turn: n.bornAt * (run.nodes.length / run.order.length),
    })),
  };
}

/** Keeps nodes of one arc at least `gap` apart without changing their order. */
export function spread(nodes: readonly { readonly depth: number }[], angles: readonly number[], ring: (d: number) => number, gap: number): number[] {
  const out = [...angles];
  const rows = new Map<number, number[]>();
  nodes.forEach((n, i) => rows.set(n.depth, [...(rows.get(n.depth) ?? []), i]));
  for (const [d, row] of rows) {
    if (d === 0 || row.length < 2) continue;
    const need = Math.min(gap / (ring(d) * Math.PI * 0.9), 1 / row.length);
    row.sort((a, b) => out[a] - out[b]);
    for (let pass = 0; pass < 24; pass += 1)
      for (let k = 1; k < row.length; k += 1) {
        const short = need - (out[row[k]] - out[row[k - 1]]);
        if (short <= 1e-6) continue;
        out[row[k - 1]] -= short / 2;
        out[row[k]] += short / 2;
      }
    const low = Math.min(0, out[row[0]]);
    const high = Math.max(1, out[row[row.length - 1]]);
    for (const i of row) out[i] = Math.min(1, Math.max(0, out[i] - low - (high - 1)));
  }
  return out;
}

/** A guided run, standing on the map of the blind one. */
export function guidedGrowth(run: SearchRun, which: 'course' | 'hard', depth: number, seed: string): Growth {
  const ring = arcAt(depth);
  const few = run.nodes.length < 90;
  const angles = few ? spread(run.nodes, anglesOnMap(run.nodes, canopy(which).at), ring, 0.27) : anglesOnMap(run.nodes, canopy(which).at);
  const path = new Set(run.path);
  const size = few ? 0.25 : 0.07;
  return {
    seed,
    pace: Math.max(9, run.nodes.length / 3),
    nodes: run.nodes,
    twigs: run.nodes.map((n, i) => ({
      parent: n.parent,
      angle: angles[i],
      radius: ring(n.depth),
      size: path.has(i) ? 0.3 : size,
      girth: path.has(i) ? 0.06 : few ? 0.032 : 0.014,
      node: path.has(i) ? COLORS.path : n.expandedAt === null ? COLORS.open : COLORS.done,
      bark: path.has(i) ? COLORS.gold : COLORS.bark,
      turn: n.bornAt * (run.nodes.length / Math.max(1, run.order.length)),
    })),
  };
}

/** The first arc stands well out, so that six plaques fit side by side. */
export const HAND_ARCS = [2.7, 4.2, 5.1] as const;
export const SAMPLED_ARCS = [2.7, 3.65, 4.05, 4.45, 4.8, 5.1] as const;
const cold = c('#6f97c4');
const warm = c('#ffae2e');
const heat = (n: MctsState['nodes'][number]) => cold.clone().lerp(warm, Math.min(1, Math.max(0, (winRate(n) - 0.12) / 0.26)));
/** A tree grown by sampling: the slice and the girth of a branch are its share of the visits. */
export function sampledGrowth(t: MctsState, seed: string, opts: { readonly active?: ReadonlySet<number>; readonly plaques?: boolean } = {}): Growth {
  const depth = (id: number): number => (t.nodes[id].parent === null ? 0 : depths[t.nodes[id].parent!] + 1);
  const depths: number[] = [];
  for (let i = 0; i < t.nodes.length; i += 1) depths.push(depth(i));
  const nodes = t.nodes.map((n, i) => ({ parent: n.parent, depth: depths[i] }));
  const total = Math.max(1, t.nodes[0].visits);
  const angles = fanAngles(nodes, (id) => (depths[id] === 1 ? Math.max(total * 0.155, t.nodes[id].visits) : Math.max(0.6, t.nodes[id].visits)));
  const ring = arcAt(6);
  const best = recommendedMove(t);
  const size = nodeSize(nodes.filter((n) => n.depth > 1), angles.filter((_, i) => depths[i] > 1), ring, 0.3, 0.06);
  return {
    seed,
    pace: Math.max(10, t.nodes.length / 3),
    nodes,
    twigs: t.nodes.map((n, i) => {
      const share = n.visits / total;
      const active = opts.active?.has(i) ?? false;
      return {
        parent: n.parent,
        angle: angles[i],
        radius: depths[i] === 0 ? 0 : (opts.plaques ? HAND_ARCS : SAMPLED_ARCS)[Math.min(depths[i], opts.plaques ? 3 : 6) - 1],
        bare: depths[i] === 1 || opts.plaques,
        size: depths[i] === 1 ? 0.86 : opts.plaques ? 0.66 : size,
        girth: i === 0 ? 0 : 0.012 + 0.26 * share ** 0.75,
        node: depths[i] === 1 && n.move === best && t.iteration > PREGROWN + 3 ? COLORS.path : heat(n),
        bark: active ? COLORS.gold : heat(n).lerp(COLORS.bark, 0.3),
        turn: i,
      };
    }),
  };
}

export function sampledTree(s: I03State): { readonly t: MctsState; readonly byHand: boolean } {
  if (s.round === 1 && s.runs.length) return { t: mctsRun(s.runs[s.runs.length - 1]), byHand: false };
  return { t: replayLog(s.log) ?? pregrown(), byHand: true };
}

/** A state as a whole number, the key that goes into the buckets: 135/42_/786 is 135420786. */
export const boardNumber = (b: Board): number => b.reduce((n, v) => n * 10 + v, 0);

export const estimateReady = (s: I02State): boolean => s.scores[1] === manhattan(I01_START);
export const guidedCourse = (): SearchRun => runSearch(I01_START, 'astar', { heuristic: 'manhattan' });
export const lastGuided = (s: I02State): I02Config | null => {
  const last = lastRun(s);
  return last && last.heuristic !== 'none' ? last : null;
};
export const blindRun = (s: I01State): SearchRun | null => (s.ran ? runOf(s.ran, 400) : null);
