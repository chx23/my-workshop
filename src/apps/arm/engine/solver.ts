/**
 * Searching the eight-puzzle for speed: boards are numbered 0…362 879 so "seen before?" is one
 * array look-up. It walks in the same order as the lesson engine (`worlds/ai/engine/search`) and is
 * tested against it. `ops` counts the work a small controller would do, by the prices below.
 */
export type Brain = 'blind' | 'misplaced' | 'distance';
export const BRAIN_IDS: readonly Brain[] = ['blind', 'misplaced', 'distance'];
export const BRAIN_NAME: Readonly<Record<Brain, string>> = { blind: '盲搜', misplaced: '数错位', distance: '数距离' };

export const STATES = 362_880;
export const REACHABLE = 181_440;

const FACT = [40320, 5040, 720, 120, 24, 6, 2, 1, 1];
export function rank(b: ArrayLike<number>): number {
  let r = 0;
  for (let i = 0; i < 9; i += 1) {
    let k = 0;
    for (let j = i + 1; j < 9; j += 1) if (b[j] < b[i]) k += 1;
    r += k * FACT[i];
  }
  return r;
}
export function unrank(r: number, out: number[] = new Array<number>(9)): number[] {
  let used = 0;
  for (let i = 0; i < 9; i += 1) {
    let k = (r / FACT[i]) | 0;
    r -= k * FACT[i];
    let v = 0;
    for (; ; v += 1) {
      if (used & (1 << v)) continue;
      if (k === 0) break;
      k -= 1;
    }
    used |= 1 << v;
    out[i] = v;
  }
  return out;
}

/** Cells next to each hole position, in the lesson's order: from below, left, above, right. */
export const NEXT: readonly (readonly number[])[] = Array.from({ length: 9 }, (_, h) => {
  const r = Math.floor(h / 3), c = h % 3;
  return [r < 2 ? h + 3 : -1, c > 0 ? h - 1 : -1, r > 0 ? h - 3 : -1, c < 2 ? h + 1 : -1].filter((x) => x >= 0);
});

const away = (tile: number, cell: number) => {
  const g = tile - 1;
  return Math.abs(Math.floor(cell / 3) - Math.floor(g / 3)) + Math.abs((cell % 3) - (g % 3));
};
/**
 * How far a board is from finished, at least. The hole is not counted: one push from home it would
 * make "misplaced" say 2, and an estimate that says too much can lead past the shortest way.
 */
export function estimate(brain: Brain, b: ArrayLike<number>): number {
  if (brain === 'blind') return 0;
  let h = 0;
  for (let i = 0; i < 9; i += 1) if (b[i]) h += brain === 'distance' ? away(b[i], i) : b[i] === i + 1 ? 0 : 1;
  return h;
}

/** Work per board looked at, per board generated, and per tile of an estimate. */
export const PRICE = { expand: 9, generate: 12, estimate: 8 } as const;

export interface SearchResult {
  readonly found: boolean;
  /** The cells to push from, in order: each tile slides into the hole. */
  readonly cells: readonly number[];
  readonly expanded: number;
  readonly generated: number;
  readonly ops: number;
  /** The first boards in the order they were created, for drawing the tree. */
  readonly tree: { readonly parent: Int32Array; readonly state: Int32Array; readonly depth: Uint8Array; readonly opened: Int32Array; readonly onPath: Uint8Array };
}

// One set of buffers, reused: a full search touches every board and must not leave garbage behind.
const ROOM = STATES + 60_000;
let pool: { state: Int32Array; parent: Int32Array; depth: Uint8Array; opened: Int32Array; link: Int32Array; best: Int32Array } | null = null;

export function search(start: readonly number[], brain: Brain, keep = 1200): SearchResult {
  const goal = rank([1, 2, 3, 4, 5, 6, 7, 8, 0]);
  pool ??= { state: new Int32Array(ROOM), parent: new Int32Array(ROOM), depth: new Uint8Array(ROOM), opened: new Int32Array(ROOM), link: new Int32Array(ROOM), best: new Int32Array(STATES) };
  const { state, parent, depth, opened, link, best } = pool;
  best.fill(-1);
  // boards of equal promise are taken first come, first served, exactly as the lesson does:
  // each promise value has its own queue, chained through `link`
  const head = new Int32Array(80).fill(-1), tail = new Int32Array(80).fill(-1);
  let count = 0;
  const add = (s: number, from: number, d: number, f: number) => {
    state[count] = s;
    parent[count] = from;
    depth[count] = d;
    opened[count] = -1;
    link[count] = -1;
    best[s] = count;
    if (tail[f] < 0) head[f] = count;
    else link[tail[f]] = count;
    tail[f] = count;
    count += 1;
  };
  add(rank(start), -1, 0, estimate(brain, start));
  const board = new Array<number>(9);
  let expanded = 0, generated = 0, end = -1;
  for (let f = 0; f < head.length && end < 0; f += 1) {
    while (head[f] >= 0) {
      const id = head[f];
      head[f] = link[id];
      if (head[f] < 0) tail[f] = -1;
      const s = state[id];
      if (best[s] !== id) continue;
      opened[id] = expanded;
      if (s === goal) {
        end = id;
        break;
      }
      expanded += 1;
      unrank(s, board);
      const hole = board.indexOf(0);
      const d = depth[id] + 1;
      for (const from of NEXT[hole]) {
        board[hole] = board[from];
        board[from] = 0;
        const next = rank(board);
        const old = best[next];
        generated += 1;
        if (old < 0 || (opened[old] < 0 && depth[old] > d)) add(next, id, d, d + estimate(brain, board));
        board[from] = board[hole];
        board[hole] = 0;
      }
    }
  }
  const cells: number[] = [];
  const path = new Set<number>();
  for (let id = end; id >= 0; id = parent[id]) {
    path.add(id);
    // the hole of the board before is where the pushed tile lands; the hole now is where it came from
    if (parent[id] >= 0) cells.push(unrank(state[id]).indexOf(0));
  }
  cells.reverse();
  const n = Math.min(keep, count);
  return {
    found: end >= 0,
    cells,
    expanded,
    generated,
    ops: expanded * PRICE.expand + generated * (PRICE.generate + (brain === 'blind' ? 0 : PRICE.estimate)),
    tree: {
      parent: parent.slice(0, n),
      state: state.slice(0, n),
      depth: depth.slice(0, n),
      opened: opened.slice(0, n),
      onPath: Uint8Array.from({ length: n }, (_, i) => (path.has(i) ? 1 : 0)),
    },
  };
}

/**
 * Every board that can be reached from `start`, ring by ring, in the order a blind search meets
 * them. `index` finds a board's place in that order.
 */
export function galaxy(start: readonly number[]) {
  const seen = new Uint8Array(STATES);
  const state = new Int32Array(REACHABLE), parent = new Int32Array(REACHABLE), depth = new Uint8Array(REACHABLE), index = new Int32Array(STATES).fill(-1);
  state[0] = rank(start);
  parent[0] = -1;
  seen[state[0]] = 1;
  index[state[0]] = 0;
  let n = 1;
  const board = new Array<number>(9);
  for (let i = 0; i < n; i += 1) {
    unrank(state[i], board);
    const hole = board.indexOf(0);
    for (const from of NEXT[hole]) {
      board[hole] = board[from];
      board[from] = 0;
      const r = rank(board);
      if (!seen[r]) {
        seen[r] = 1;
        index[r] = n;
        state[n] = r;
        parent[n] = i;
        depth[n] = depth[i] + 1;
        n += 1;
      }
      board[from] = board[hole];
      board[hole] = 0;
    }
  }
  return { count: n, state: state.subarray(0, n), parent: parent.subarray(0, n), depth: depth.subarray(0, n), index };
}

/** A repeatable shuffle: `steps` legal pushes from the finished board, never straight back. */
export function shuffle(seed: number, steps: number): number[] {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  const b = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  let last = -1;
  for (let i = 0; i < steps; i += 1) {
    const hole = b.indexOf(0);
    const options = NEXT[hole].filter((c) => c !== last);
    const from = options[Math.floor(rnd() * options.length)];
    b[hole] = b[from];
    b[from] = 0;
    last = hole;
  }
  return b;
}
