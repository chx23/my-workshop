import { CELLS, Grid, PLAIN_ORDER, RODS, TALL, type Moves } from './board.ts';
import { policyOf, UNTRAINED, VALUE, valueOf, type Net } from './nets.ts';

/** Scores are whole numbers seen from the side to move: a win is 10 000 less the moves it takes. */
export const WIN = 10_000;
/** The value network speaks in thousandths. */
export const UNIT = 1000;
export const isWin = (score: number) => Math.abs(score) > WIN / 2;
/** Moves until the end, for a score that is a proven win or loss. */
export const movesToEnd = (score: number) => WIN - Math.abs(score);

/** What a search says about a position it does not look past. `none`: it only knows won, lost and "not decided". */
export type Judge = 'none' | 'net' | 'dice';
export interface Method {
  /** α-β: stop as soon as a reply is good enough to refute the move. */
  readonly cut: boolean;
  readonly judge: Judge;
  /** The policy network puts the moves in order, the promising ones first… */
  readonly guide: boolean;
  /** …and only so many of them are looked at. Without the network there is nothing to choose by: 16. */
  readonly width: number;
}
export interface Limits {
  readonly depth: number;
  /** Positions the search may look at, all rounds together. */
  readonly budget: number;
}

/** What became of a branch of the drawn tree. */
export const SEEN = 0, CUT = 1, DROPPED = 2;
export const EXACT = 0, AT_LEAST = 1, AT_MOST = 2;
/** The last complete round, position by position in the order they were looked at. */
export interface Tree {
  readonly parent: Int32Array;
  readonly rod: Int8Array;
  readonly ply: Uint8Array;
  /** From the side that is thinking. */
  readonly score: Int16Array;
  /** Whether `score` is the value itself or only a bound: after a cut nobody knows the rest. */
  readonly bound: Uint8Array;
  readonly state: Uint8Array;
}
/** One comparison that ended the search of a position. */
export interface Refutation {
  /** Index in the tree. */
  readonly at: number;
  /** Both from the side that is thinking. */
  readonly score: number;
  readonly limit: number;
}
export interface Thought {
  readonly rod: number;
  readonly score: number;
  /** Rounds that were finished: all moves up to this depth were taken into account. */
  readonly depth: number;
  /** The budget ran out before the asked depth. */
  readonly short: boolean;
  /** Positions looked at in all rounds, and in the last complete one. */
  readonly nodes: number;
  readonly last: number;
  /** Branches never looked at in the last complete round: refuted by α-β, or left out by the policy. */
  readonly cut: number;
  readonly dropped: number;
  /** The best moves of both sides, starting with `rod`. */
  readonly line: readonly number[];
  readonly tree: Tree | null;
  readonly refuted: Refutation | null;
}

const ROOM = CELLS + 1;

/** Looks ever deeper until the asked depth is reached or the budget is spent. Same input, same answer. */
export function think(moves: Moves, method: Method, limits: Limits, draw = false): Thought {
  const g = new Grid(moves);
  const { cut, judge, guide } = method;
  const width = guide ? method.width : RODS;
  const guess: Net | null = judge === 'none' ? null : judge === 'net' ? VALUE : UNTRAINED;
  const lists = Array.from({ length: ROOM }, () => new Int8Array(RODS));
  const lines = Array.from({ length: ROOM }, () => new Int8Array(ROOM));
  const long = new Uint8Array(ROOM);
  const killer = new Int8Array(ROOM).fill(-1);
  const rank = new Float64Array(RODS);
  const { budget } = limits;
  let spent = 0, over = false, cuts = 0, drops = 0;
  let log: { parent: number[]; rod: number[]; ply: number[]; score: number[]; bound: number[]; state: number[] } | null = null;
  let refuted: Refutation | null = null;

  const note = (parent: number, rod: number, ply: number, state: number) => {
    const l = log!;
    l.parent.push(parent);
    l.rod.push(rod);
    l.ply.push(ply);
    l.score.push(0);
    l.bound.push(EXACT);
    l.state.push(state);
    return l.parent.length - 1;
  };

  /** Moves worth looking at, best guesses first. The tail of the list is what the policy left out. */
  function order(ply: number): number {
    const list = lists[ply];
    let n = 0;
    for (const r of PLAIN_ORDER) if (g.tall[r] < TALL) list[n++] = r;
    if (guide) {
      policyOf(g, rank);
      for (let i = 1; i < n; i += 1) {
        const r = list[i];
        let k = i;
        while (k > 0 && rank[list[k - 1]] < rank[r]) list[k] = list[--k];
        list[k] = r;
      }
      return n;
    }
    // at the root the order never changes, so that equal scores are settled the same way by every method
    if (cut && ply > 0) {
      const front = (r: number) => {
        const k = list.indexOf(r);
        if (k <= 0 || k >= n) return;
        list.copyWithin(1, 0, k);
        list[0] = r;
      };
      if (killer[ply] >= 0) front(killer[ply]);
      const me = g.count & 1;
      for (let i = n - 1; i >= 0; i -= 1) if (g.completes(me, list[i] + 16 * g.tall[list[i]])) {
        front(list[i]);
        break;
      }
    }
    return n;
  }

  function visit(depth: number, ply: number, alpha: number, beta: number, won: boolean, id: number): number {
    long[ply] = 0;
    let best: number;
    if (won) best = ply - WIN;
    else if (g.count === CELLS) best = 0;
    else if (depth === 0) best = guess ? Math.round(valueOf(g, guess) * UNIT) : 0;
    else {
      const n = order(ply), list = lists[ply], look = Math.min(n, width);
      const from = alpha;
      best = -Infinity;
      let i = 0;
      for (; i < look; i += 1) {
        if (spent >= budget) {
          over = true;
          return 0;
        }
        spent += 1;
        const rod = list[i];
        const child = log ? note(id, rod, ply + 1, SEEN) : -1;
        const ends = g.play(rod);
        // not a plain minus: there is no such thing as minus zero on a board
        const v = 0 - visit(depth - 1, ply + 1, -beta, -alpha, ends, child);
        g.undo(rod);
        if (over) return 0;
        if (v > best) {
          best = v;
          const line = lines[ply], below = lines[ply + 1];
          line[0] = rod;
          for (let k = 0; k < long[ply + 1]; k += 1) line[k + 1] = below[k];
          long[ply] = long[ply + 1] + 1;
        }
        if (cut && best > alpha) alpha = best;
        if (cut && alpha >= beta) {
          killer[ply] = rod;
          i += 1;
          break;
        }
      }
      cuts += look - i;
      drops += n - look;
      if (log) {
        for (let k = i; k < n; k += 1) note(id, list[k], ply + 1, k < look ? CUT : DROPPED);
        if (cut && i < look) {
          const sign = ply & 1 ? -1 : 1;
          // the most telling comparison: near the root, with plenty left to skip, and not about a sure win
          if (id > 0 && !isWin(best) && !isWin(beta) && (!refuted || ply < log.ply[refuted.at])) refuted = { at: id, score: sign * best, limit: sign * beta };
        }
        const mine = !(ply & 1);
        log.bound[id] = best >= beta && cut ? (mine ? AT_LEAST : AT_MOST) : best <= from && cut ? (mine ? AT_MOST : AT_LEAST) : EXACT;
      }
    }
    if (log) log.score[id] = ply & 1 ? 0 - best : best;
    return best;
  }

  let done: Thought = { rod: lists[0][0], score: 0, depth: 0, short: true, nodes: 0, last: 0, cut: 0, dropped: 0, line: [], tree: null, refuted: null };
  order(0);
  done = { ...done, rod: lists[0][0] };
  const deepest = Math.min(limits.depth, CELLS - g.count);
  for (let depth = 1; depth <= deepest; depth += 1) {
    const before = spent;
    cuts = drops = 0;
    refuted = null;
    if (draw) {
      log = { parent: [], rod: [], ply: [], score: [], bound: [], state: [] };
      note(-1, -1, 0, SEEN);
    }
    const score = visit(depth, 0, -Infinity, Infinity, false, 0);
    if (over) break;
    done = {
      rod: lines[0][0],
      score,
      depth,
      short: false,
      nodes: spent,
      last: spent - before,
      cut: cuts,
      dropped: drops,
      line: Array.from(lines[0].subarray(0, long[0])),
      tree: log && {
        parent: Int32Array.from(log.parent),
        rod: Int8Array.from(log.rod),
        ply: Uint8Array.from(log.ply),
        score: Int16Array.from(log.score),
        bound: Uint8Array.from(log.bound),
        state: Uint8Array.from(log.state),
      },
      refuted,
    };
    // nothing deeper can change a proven end
    if (isWin(score) && movesToEnd(score) <= depth) break;
  }
  return { ...done, nodes: spent, short: over };
}

/** The positions along the best line, starting with the root. */
export function bestPath(tree: Tree, line: readonly number[]): number[] {
  const out = [0];
  for (const rod of line) {
    const at = out[out.length - 1];
    let next = -1;
    for (let i = at + 1; i < tree.parent.length && next < 0; i += 1) if (tree.parent[i] === at && tree.rod[i] === rod && tree.state[i] === SEEN) next = i;
    if (next < 0) break;
    out.push(next);
  }
  return out;
}

/** Keeps every position that was looked at, and of the struck-off branches those nearest to the root. */
export function thin(tree: Tree, most: number): Tree {
  const n = tree.parent.length, per = new Int32Array(ROOM + 1);
  for (let i = 0; i < n; i += 1) if (tree.state[i] !== SEEN) per[tree.ply[i]] += 1;
  let deep = 0, kept = 0;
  while (deep < ROOM && kept + per[deep + 1] <= most) kept += per[(deep += 1)];
  const rest = most - kept, every = per[deep + 1] ? Math.ceil(per[deep + 1] / Math.max(1, rest)) : 1;
  const keep: number[] = [];
  let k = 0;
  for (let i = 0; i < n; i += 1) if (tree.state[i] === SEEN || tree.ply[i] <= deep || (tree.ply[i] === deep + 1 && rest > 0 && k++ % every === 0)) keep.push(i);
  const place = new Int32Array(n);
  keep.forEach((i, at) => (place[i] = at));
  const pick = <T extends Int32Array | Int16Array | Int8Array | Uint8Array>(from: T, to: T): T => {
    keep.forEach((i, at) => (to[at] = from[i]));
    return to;
  };
  return {
    parent: Int32Array.from(keep, (i) => (i ? place[tree.parent[i]] : -1)),
    rod: pick(tree.rod, new Int8Array(keep.length)),
    ply: pick(tree.ply, new Uint8Array(keep.length)),
    score: pick(tree.score, new Int16Array(keep.length)),
    bound: pick(tree.bound, new Uint8Array(keep.length)),
    state: pick(tree.state, new Uint8Array(keep.length)),
  };
}

/** One exhaustive tree with everything struck off that α-β did not need, both to the same depth. */
export function overlay(full: Tree, pruned: Tree): Tree {
  const kids = (t: Tree) => {
    const m = new Map<number, number>();
    for (let i = 1; i < t.parent.length; i += 1) if (t.state[i] === SEEN) m.set(t.parent[i] * 16 + t.rod[i], i);
    return m;
  };
  const seen = kids(pruned), twin = new Int32Array(full.parent.length).fill(-1), state = new Uint8Array(full.parent.length);
  twin[0] = 0;
  for (let i = 1; i < full.parent.length; i += 1) {
    const p = twin[full.parent[i]];
    twin[i] = p < 0 ? -1 : (seen.get(p * 16 + full.rod[i]) ?? -1);
    state[i] = twin[i] < 0 ? CUT : SEEN;
  }
  return { ...full, state };
}
