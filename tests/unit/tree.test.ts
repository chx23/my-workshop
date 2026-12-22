import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import tree from '../../src/apps/tree/index.tsx';
import { ARENA_SEED, game, opening, share } from '../../src/apps/tree/engine/arena.ts';
import { cellAt, CELLS, cellsOf, Grid, heights, isGame, LINE_HI, LINE_LO, LINES, outcome, rodName, sideOf, THROUGH, type Moves } from '../../src/apps/tree/engine/board.ts';
import { attempt, CHECKED, DRAWN, FOUR, NARROW, PASSING, PUZZLES, SAME_AT, TRIED, work } from '../../src/apps/tree/engine/exam.ts';
import { BUDGET, DEPTHS, JUDGES as JUDGED_BY, METHOD_IDS, METHODS, WIDTHS, type Setup } from '../../src/apps/tree/engine/methods.ts';
import { INPUTS, inputs, policyOf, POLICY, REPORT, sharesOf, UNTRAINED, VALUE, valueOf } from '../../src/apps/tree/engine/nets.ts';
import { forces, helpless, safeMoves, winningMoves } from '../../src/apps/tree/engine/prove.ts';
import { randomOf } from '../../src/apps/tree/engine/random.ts';
import { ARENA, PAIR_IDS, playersOf, RATES, tally } from '../../src/apps/tree/engine/rates.ts';
import { AT_LEAST, AT_MOST, bestPath, CUT, DROPPED, EXACT, isWin, movesToEnd, SEEN, think, thin, UNIT, WIN, type Judge, type Tree } from '../../src/apps/tree/engine/search.ts';
import { boardOf, choices, enter, findings, forceOf, given, HALF, KEEPS, knows, oddsAt, reduce, restore, sameOf, scoreText, serialize, thoughtOf, thousands, trialOf, unsure, verdict, waysTo, type TreeAction, type TreeState } from '../../src/apps/tree/model.ts';
import { nearest, plant } from '../../src/apps/tree/scenes/chart.ts';
import { DOME, PLOT } from '../../src/apps/tree/scenes/layout.ts';
import { fallen } from '../../src/apps/tree/scenes/Rack.tsx';
import { trace } from '../../src/apps/tree/trace.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const run = (s: TreeState, ...actions: TreeAction[]) => actions.reduce(reduce, s);
// two minutes of plain computing: without a break in between the test runner takes this file for dead
afterEach(() => new Promise((r) => setTimeout(r)));
/** Random games that nobody has won yet, `beads` long. */
function randomGame(r: () => number, beads: number): number[] {
  for (;;) {
    const g = new Grid(), moves: number[] = [];
    let won = false;
    while (moves.length < beads && !won) {
      const rod = Math.floor(r() * 16);
      if (g.tall[rod] > 3) continue;
      won = g.play(rod);
      moves.push(rod);
    }
    if (!won) return moves;
  }
}

/* A second set of rules, written without a single bit, to check the first one against. */
const NAIVE_LINES = (() => {
  const out: number[][] = [], dirs = [-1, 0, 1];
  for (let x = 0; x < 4; x += 1) for (let y = 0; y < 4; y += 1) for (let z = 0; z < 4; z += 1) for (const a of dirs) for (const b of dirs) for (const c of dirs) {
    if (!a && !b && !c) continue;
    const cells = [0, 1, 2, 3].map((k) => [x + a * k, y + b * k, z + c * k]);
    if (cells.every((p) => p.every((v) => v >= 0 && v < 4))) out.push(cells.map(([p, q, s]) => cellAt(p, q, s)).sort((p, q) => p - q));
  }
  return [...new Map(out.map((l) => [l.join(), l])).values()];
})();
const naiveWinner = (moves: Moves) => {
  const cells = cellsOf(moves);
  for (const side of [0, 1]) {
    const mine = new Set(cells.filter((_, i) => (i & 1) === side));
    if (NAIVE_LINES.some((l) => l.every((c) => mine.has(c)))) return side;
  }
  return null;
};
/** Plain minimax without any cut, from the side to move. */
function minimax(moves: Moves, depth: number, judge: (m: Moves) => number, ply = 0): number {
  if (naiveWinner(moves) !== null) return ply - WIN;
  if (moves.length === CELLS) return 0;
  if (depth === 0) return judge(moves);
  const h = heights(moves);
  let best = -Infinity;
  for (let r = 0; r < 16; r += 1) if (h[r] < 4) best = Math.max(best, 0 - minimax([...moves, r], depth - 1, judge, ply + 1));
  return best;
}
const JUDGES: Readonly<Record<Judge, (m: Moves) => number>> = {
  none: () => 0,
  net: (m) => Math.round(valueOf(new Grid(m)) * UNIT),
  dice: (m) => Math.round(valueOf(new Grid(m), UNTRAINED) * UNIT),
};

describe('the board', () => {
  it('has the 76 lines of a 4 × 4 × 4 cube and no other', () => {
    // every line leaves a cube of side 6 around this one at both ends
    expect(LINES.length).toBe((6 ** 3 - 4 ** 3) / 2);
    expect(LINES.length).toBe(76);
    const names = (ls: readonly (readonly number[])[]) => new Set(ls.map((l) => [...l].sort((a, b) => a - b).join()));
    expect(names(LINES)).toEqual(names(NAIVE_LINES));
    // the sixteen corners and centres lie on seven lines, all other cells on four
    expect(THROUGH.filter((t) => t.length === 7).length).toBe(16);
    expect(THROUGH.filter((t) => t.length === 4).length).toBe(48);
  });
  it('splits every line into two halves of 32 bits', () => {
    LINES.forEach((l, i) => {
      const bits = Array.from({ length: 64 }, (_, c) => ((c < 32 ? LINE_LO[i] : LINE_HI[i]) >>> (c & 31)) & 1);
      expect(bits.flatMap((b, c) => (b ? [c] : []))).toEqual([...l].sort((a, b) => a - b));
    });
  });
  it('sees a finished line exactly when the slow rules see one, and undoes every move', () => {
    const r = randomOf(1);
    let wins = 0, draws = 0;
    for (let n = 0; n < 400; n += 1) {
      const g = new Grid(), moves: number[] = [];
      let won = false;
      while (!won && moves.length < CELLS) {
        const rod = Math.floor(r() * 16);
        if (g.tall[rod] > 3) continue;
        won = g.play(rod);
        moves.push(rod);
        if (won || n % 20 === 0) expect(naiveWinner(moves)).toBe(won ? sideOf(moves) ^ 1 : null);
      }
      if (won) wins += 1;
      else draws += 1;
      expect(outcome(moves)).toMatchObject({ over: true, winner: won ? sideOf(moves) ^ 1 : null });
      expect(isGame(moves)).toBe(true);
      expect(isGame([...moves, 0])).toBe(false);
      for (const rod of [...moves].reverse()) g.undo(rod);
      expect([...g.lo, ...g.hi, ...g.tall, g.count].every((v) => v === 0)).toBe(true);
    }
    expect(wins).toBeGreaterThan(300);
    expect(draws).toBeLessThan(100);
  });
  it('names the rods and refuses what is not a game', () => {
    expect([0, 3, 12, 15].map(rodName)).toEqual(['A1', 'D1', 'A4', 'D4']);
    for (const bad of [null, 'abc', [16], [-1], [0.5], [0, 0, 0, 0, 0], ['0'], [0, 4, 1, 5, 2, 6, 3, 7]]) expect(isGame(bad)).toBe(false);
  });
});

describe('the search', () => {
  it('gives the same move and score with and without α-β, for any way of judging', () => {
    const r = randomOf(7);
    let fewer = 0, n = 0;
    for (let k = 0; k < 420; k += 1) {
      const moves = randomGame(r, 4 + Math.floor(r() * 34)), depth = 2 + (k % 2), judge = (['none', 'net', 'dice'] as const)[k % 3];
      const limits = { depth, budget: 1e9 };
      const full = think(moves, { cut: false, judge, guide: false, width: 16 }, limits), cut = think(moves, { cut: true, judge, guide: false, width: 16 }, limits);
      expect([cut.score, cut.rod, cut.depth], moves.join()).toEqual([full.score, full.rod, full.depth]);
      expect(cut.nodes).toBeLessThanOrEqual(full.nodes);
      // many random positions are won or lost at once: there is nothing left to prune in them
      if (isWin(full.score)) continue;
      if (cut.nodes < full.nodes) fewer += 1;
      n += 1;
    }
    expect(n).toBeGreaterThan(100);
    expect(fewer).toBe(n);
  });
  it('agrees with a plain minimax that shares no code with it', () => {
    const r = randomOf(11);
    for (let k = 0; k < 45; k += 1) {
      const moves = randomGame(r, 6 + Math.floor(r() * 30)), judge = (['none', 'net', 'dice'] as const)[k % 3], depth = k % 9 === 0 ? 3 : 2;
      const t = think(moves, { cut: true, judge, guide: false, width: 16 }, { depth, budget: 1e9 });
      expect(t.score, moves.join()).toBe(minimax(moves, t.depth, JUDGES[judge]));
      // the chosen move really has this value
      expect(0 - minimax([...moves, t.rod], t.depth - 1, JUDGES[judge], 1)).toBe(t.score);
      // the best line is playable and ends at the promised value
      expect(isGame([...moves, ...t.line])).toBe(true);
      if (isWin(t.score)) expect(t.line.length).toBe(movesToEnd(t.score));
    }
  });
  it('counts by positions, never beyond the budget, and always answers the same', () => {
    const r = randomOf(3);
    for (let k = 0; k < 24; k += 1) {
      const moves = randomGame(r, 8 + k);
      for (const id of METHOD_IDS) {
        const limits = { depth: 64, budget: 3000 }, a = think(moves, METHODS[id], limits);
        expect(a.nodes).toBeLessThanOrEqual(3000);
        expect(a).toEqual(think(moves, METHODS[id], limits));
        expect(heights(moves)[a.rod]).toBeLessThan(4);
        // the drawing changes nothing
        expect({ ...think(moves, METHODS[id], limits, true), tree: null, refuted: null }).toEqual({ ...a, refuted: null });
      }
    }
  });
  it('draws a tree in which every score follows from the ones below', () => {
    const r = randomOf(5);
    for (let k = 0; k < 12; k += 1) {
      const moves = randomGame(r, 10 + k * 2), full = think(moves, { ...METHODS.value, cut: false }, { depth: 3, budget: 1e9 }, true).tree!;
      const best = new Map<number, number>();
      for (let i = full.parent.length - 1; i > 0; i -= 1) {
        const p = full.parent[i], sign = full.ply[p] % 2 ? -1 : 1, v = sign * full.score[i];
        if (!best.has(p) || v > best.get(p)!) best.set(p, v);
      }
      for (const [p, v] of best) expect(full.score[p]).toBe((full.ply[p] % 2 ? 0 - v : v) + 0);
      const cut = think(moves, METHODS.value, { depth: 3, budget: 1e9 }, true), t = cut.tree!;
      expect(t.state.filter((s) => s === SEEN).length).toBe(cut.last + 1);
      expect(t.state.filter((s) => s === CUT).length).toBe(cut.cut);
      expect(t.state.filter((s) => s === DROPPED).length).toBe(0);
      // what a cut left behind is only a bound, and the bound is right
      const at = (id: number) => minimax([...moves, ...waysTo(t, id)], 3 - t.ply[id], JUDGES.net, t.ply[id]) * (t.ply[id] % 2 ? -1 : 1);
      const cuts = [...t.bound.keys()].filter((i) => t.bound[i] !== EXACT && t.ply[i] === 2 && t.state[i] === SEEN).slice(0, 5);
      for (const i of cuts) {
        if (t.bound[i] === AT_LEAST) expect(at(i)).toBeGreaterThanOrEqual(t.score[i]);
        if (t.bound[i] === AT_MOST) expect(at(i)).toBeLessThanOrEqual(t.score[i]);
      }
      const path = bestPath(t, cut.line);
      expect(waysTo(t, path.at(-1)!)).toEqual(cut.line);
      if (cut.refuted) {
        const { at: id, score, limit } = cut.refuted;
        expect(t.ply[id] % 2 ? score <= limit : score >= limit).toBe(true);
        expect([...t.parent.keys()].some((i) => t.parent[i] === id && t.state[i] === CUT)).toBe(true);
      }
    }
  });
  it('keeps every visited position when a drawing is thinned out', () => {
    const t = think(FOUR.moves, METHODS.policy, { depth: 64, budget: BUDGET }, true).tree!, seen = (x: Tree) => x.state.filter((s) => s === SEEN).length;
    const small = thin(t, 500);
    expect(seen(small)).toBe(seen(t));
    expect(small.parent.length).toBeLessThanOrEqual(seen(t) + 502);
    for (let i = 1; i < small.parent.length; i += 1) expect(small.parent[i]).toBeLessThan(i);
  });
});

describe('the networks', () => {
  const stored = readFileSync('src/apps/tree/engine/nets.json', 'utf8').trim();
  const probe = JSON.parse(readFileSync('tests/fixtures/tree-nets.json', 'utf8')) as { boards: number[][]; value: number[]; policy: number[][]; inputs: number[] };
  it('answers in the browser as it did in the training', () => {
    probe.boards.forEach(([a, b, c, d], i) => {
      // the record begins with the side to move
      const g = new Grid(), beads = (v: number) => (v >>> 0).toString(2).split('1').length - 1;
      g.count = beads(a) + beads(b) + beads(c) + beads(d);
      const me = g.count & 1;
      [g.lo[me], g.hi[me], g.lo[me ^ 1], g.hi[me ^ 1]] = [a, b, c, d];
      expect(inputs(g)).toBe(probe.inputs[i]);
      expect(Math.abs(valueOf(g) - probe.value[i])).toBeLessThan(1e-3);
      policyOf(g).forEach((p, k) => expect(Math.abs(p - probe.policy[i][k])).toBeLessThan(1e-3));
    });
    expect(probe.boards.length).toBe(24);
  });
  it('is small, and is the one the report speaks of', () => {
    // the hash was taken of the weights alone, before the report was put between them
    const weights = stored.slice(0, stored.indexOf('"report":')) + stored.slice(stored.lastIndexOf('"value":'));
    expect(createHash('sha256').update(weights).digest('hex')).toBe(REPORT.sha256);
    const size = [VALUE, POLICY].flatMap((n) => Object.values(n)).reduce((n, w) => n + w.length, 0);
    expect(size).toBe(REPORT.bytes);
    expect(size).toBeLessThan(64 * 1024);
    expect(VALUE.a.length % INPUTS).toBe(0);
  });
  it('knows more than it would by chance', () => {
    expect(REPORT.value.error).toBeLessThan(REPORT.value.blind - 0.1);
    expect(REPORT.value.side).toBeGreaterThan(0.6);
    // 1 of 16 rods would be right 6 % of the time
    expect(REPORT.policy.kept['1']).toBeGreaterThan(0.4);
    expect(REPORT.policy.kept['8']).toBeGreaterThan(0.95);
  });
  it('shares one whole among the rods that are open', () => {
    const g = new Grid([0, 0, 0, 0, 5]), s = sharesOf(g);
    expect(s[0]).toBe(0);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
});

describe('the tournament', () => {
  it('pairs every opening, both ways round, and never starts with a won position', () => {
    for (let k = 0; k < 40; k += 1) {
      const m = opening(k), g = new Grid(m);
      expect(m.length).toBe(6);
      expect(outcome(m).over).toBe(false);
      expect(forces(g, 1)).toBe(false);
    }
    expect(ARENA.seed).toBe(ARENA_SEED);
    expect(ARENA.budget).toBe(BUDGET);
    // the results belong to the networks that are used, not to earlier ones
    expect((JSON.parse(readFileSync('src/apps/tree/engine/arena.json', 'utf8')) as { nets: string }).nets).toBe(REPORT.sha256);
  });
  it('shows what was really played: single games again, move by move', { timeout: 120_000 }, () => {
    for (const [i, id] of PAIR_IDS.entries()) {
      const { results, games, won, drawn, lost } = RATES[id];
      expect(games).toBe(200);
      expect(won + drawn + lost).toBe(games);
      const index = (i * 37 + 5) % games, [a, b] = playersOf(id);
      expect('-=+'[game(a, b, index).result + 1], `${id} ${index}`).toBe(results[index]);
    }
  });
  it('gives the interval of Wilson', () => {
    // 50 of 100: a textbook value
    const s = share({ won: 50, drawn: 0, lost: 50 });
    expect([s.rate, s.low, s.high].map((v) => +v.toFixed(3))).toEqual([0.5, 0.404, 0.596]);
    expect(tally('++-=')).toEqual({ won: 2, drawn: 1, lost: 1 });
  });
  it('supports what the page says about depth and judgement', () => {
    expect(RATES['cut-full'].low).toBeGreaterThan(0.5);
    expect(RATES['value-cut'].low).toBeGreaterThan(0.8);
    // weights from the dice are no help
    expect(RATES['dice-cut'].high).toBeLessThan(RATES['value-cut'].low);
    // a few moves less look further, far too few overlook too much
    expect(RATES.keep8.low).toBeGreaterThan(0.5);
    expect(RATES.keep4.high).toBeLessThan(0.5);
    expect(RATES.keep2.high).toBeLessThan(RATES.keep4.low);
    // every stop of the dial has been played, and fewer moves never do better below eight
    const kept = KEEPS.map((k) => RATES[`keep${k}` as keyof typeof RATES].rate);
    expect(kept.every((r) => r > 0)).toBe(true);
    for (let i = 1; i < 6; i += 1) expect(kept[i]).toBeGreaterThan(kept[i - 1]);
    // "all" still lets the policy put them in order: neither better nor worse than without it
    expect(RATES.keep16.low).toBeLessThan(0.5);
    expect(RATES.keep16.high).toBeGreaterThan(0.5);
  });
});

describe('proofs', () => {
  /** The same question without any table or short cut. */
  function slowly(moves: Moves, within: number): boolean {
    const h = heights(moves), me = sideOf(moves);
    for (let r = 0; r < 16; r += 1) {
      if (h[r] > 3) continue;
      const next = [...moves, r];
      if (naiveWinner(next) === me) return true;
      if (within < 3) continue;
      const g = heights(next);
      if (g.every((n, k) => n > 3 || (naiveWinner([...next, k]) === null && slowly([...next, k], within - 2)))) return true;
    }
    return false;
  }
  it('agree with the slow way', () => {
    const r = randomOf(21);
    let yes = 0;
    for (let k = 0; k < 160; k += 1) {
      const moves = randomGame(r, 16 + Math.floor(r() * 20)), fast = forces(new Grid(moves), 3);
      expect(fast, moves.join()).toBe(slowly(moves, 3));
      yes += Number(fast);
    }
    expect(yes).toBeGreaterThan(20);
    // one move is one move: two threats at once still need another
    for (let k = 0; k < 200; k += 1) {
      const moves = randomGame(r, 12 + (k % 24));
      expect(winningMoves(moves, 1)).toEqual([...Array(16).keys()].filter((rod) => heights(moves)[rod] < 4 && naiveWinner([...moves, rod]) !== null));
    }
  });
  it('agree with a deep search on who wins', () => {
    const r = randomOf(22);
    for (let k = 0; k < 60; k += 1) {
      const moves = randomGame(r, 18 + Math.floor(r() * 16)), t = think(moves, METHODS.cut, { depth: 5, budget: 3e6 });
      if (!t.short) expect(forces(new Grid(moves), 5), moves.join()).toBe(isWin(t.score) && t.score > 0);
    }
  });
  it('cover eight different puzzles of both kinds, fifteen moves ahead', () => {
    expect(PUZZLES.length).toBe(8);
    expect(CHECKED).toBeGreaterThanOrEqual(15);
    for (const kind of ['win', 'hold']) expect(PUZZLES.filter((p) => p.kind === kind).length).toBeGreaterThanOrEqual(3);
    // whoever always plays the same rod gets nowhere
    expect(new Set(PUZZLES.map((p) => p.answers[0])).size).toBeGreaterThanOrEqual(7);
  });
  it.each(PUZZLES.map((p, i) => [i + 1, p] as const))('back puzzle %i: the listed moves are right and all others are not', { timeout: 120_000 }, (_, p) => {
    expect(isGame(p.moves)).toBe(true);
    const g = new Grid(p.moves);
    expect(p.answers.length).toBeGreaterThan(0);
    expect(p.answers.length).toBeLessThanOrEqual(2);
    if (p.kind === 'win') {
      expect(forces(g, p.within)).toBe(true);
      expect(forces(g, p.within - 2)).toBe(false);
      expect(winningMoves(p.moves, CHECKED)).toEqual(p.answers);
    } else {
      // the side to move is not lost yet, and only the listed moves keep it so: each for CHECKED moves more
      expect(helpless(g, 12)).toBe(false);
      expect(safeMoves(p.moves, CHECKED)).toEqual(p.answers);
    }
  });
});

/** How many of the settings solve all eight puzzles. The generator prints them. */
const PASSED = 4;

describe('the exhibits', () => {
  it('prunes without changing the answer, on every position shown', () => {
    SAME_AT.forEach((moves, at) => {
      expect(isGame(moves)).toBe(true);
      const { full, cut, tree: t } = work({ kind: 'same', at });
      expect([cut.rod, cut.score]).toEqual([full.rod, full.score]);
      expect(cut.last).toBeLessThan(full.last * 0.5);
      expect(t.state.filter((s) => s === SEEN).length).toBe(cut.last + 1);
      expect(t.parent.length).toBe(full.last + 1);
    });
  });
  it('lets four methods look at equally many positions: deeper is not always better', { timeout: 60_000 }, () => {
    const a = work({ kind: 'force' }), depth = METHOD_IDS.map((id) => a[id].depth);
    for (const id of METHOD_IDS) expect(a[id].nodes).toBeLessThanOrEqual(BUDGET);
    expect(depth[3]).toBe(Math.max(...depth));
    expect(depth[0]).toBe(Math.min(...depth));
    const safe = safeMoves(FOUR.moves, CHECKED);
    expect(safe).toEqual(FOUR.safe);
    // without a judge both look further than they understand, with one the machine finds a move that holds
    expect(METHOD_IDS.map((id) => safe.includes(a[id].rod))).toEqual([false, false, true, true]);
  });
  it('says how deep the four methods mostly get, not only on the position that was picked', () => {
    const shown = work({ kind: 'force' });
    expect(FOUR.among).toBeGreaterThan(300);
    expect(FOUR.usual.length).toBe(METHOD_IDS.length);
    FOUR.usual.forEach(([from, to], i) => {
      expect(from).toBeGreaterThan(0);
      expect(to).toBeGreaterThanOrEqual(from);
      expect(shown[METHOD_IDS[i]].depth).toBeGreaterThanOrEqual(from);
    });
    // the picked one flatters the policy, the order of the methods is the usual one
    expect(shown.policy.depth).toBeGreaterThanOrEqual(FOUR.usual[3][1]);
    expect(FOUR.usual[3][0]).toBeGreaterThan(FOUR.usual[0][1]);
  });
  it('overlooks the threat when the policy keeps too few moves, and holds when it keeps enough', { timeout: 60_000 }, () => {
    const g = new Grid(NARROW.moves);
    expect(sideOf(NARROW.moves)).toBe(1);
    // whatever else the machine plays, the player completes the line
    for (const [rod, h] of heights(NARROW.moves).entries()) if (h < 4 && rod !== NARROW.block) expect(winningMoves([...NARROW.moves, rod], 1)).toContain(NARROW.block);
    expect(safeMoves(NARROW.moves, CHECKED)).toContain(NARROW.block);
    expect(forces(g, 1)).toBe(false);
    for (const keep of KEEPS) {
      const t = work({ kind: 'narrow', keep });
      expect(t.rod === NARROW.block, `keeps ${keep}`).toBe(keep > NARROW.falls);
      // the lights on the rods tell the truth about what is looked at
      const seen = new Set(waysFirst(t.tree!));
      oddsAt(NARROW.moves, keep).forEach((o, rod) => o.kept || expect(seen.has(rod)).toBe(false));
      if (keep > NARROW.falls) continue;
      // what the page says of a fall: left out on its own turn, and again among the answers to the move it chose
      const tree = t.tree!, chosen = [...tree.parent.keys()].find((i) => tree.parent[i] === 0 && tree.state[i] === SEEN && tree.rod[i] === t.rod)!;
      expect(seen.has(NARROW.block)).toBe(false);
      expect([...tree.parent.keys()].filter((i) => tree.parent[i] === chosen && tree.state[i] === SEEN).map((i) => tree.rod[i])).not.toContain(NARROW.block);
    }
    expect(NARROW.falls).toBeGreaterThanOrEqual(3);
  });
  const waysFirst = (t: Tree) => [...t.parent.keys()].filter((i) => t.parent[i] === 0 && t.state[i] === SEEN).map((i) => t.rod[i]);
  it('solves all puzzles with several different settings and with none of the careless ones', { timeout: 120_000 }, () => {
    const solves = (s: Setup) => PUZZLES.every((p) => attempt(p, s, false).right);
    expect(PASSING.length).toBeGreaterThanOrEqual(2);
    expect(PASSING.length).toBeLessThan(TRIED / 10);
    for (const s of PASSING.slice(0, 6)) expect(solves(s), JSON.stringify(s)).toBe(true);
    // one that looks at every move, and one that lets the policy choose
    expect(PASSING.some((s) => s.width === 16)).toBe(true);
    expect(PASSING.some((s) => s.width < 16)).toBe(true);
    const good = PASSING[0];
    for (const bad of [{ ...good, depth: 1 }, { ...good, cut: false }, { ...good, judge: 'none' }, { ...good, judge: 'dice' }, { ...good, width: 2 }, { ...good, depth: 8, width: 16 }] as Setup[]) expect(solves(bad), JSON.stringify(bad)).toBe(false);
  });
  it('lets exactly the listed settings through, and tells every other one what to change', { timeout: 300_000 }, async () => {
    const all: Setup[] = JUDGED_BY.flatMap((judge) => WIDTHS.flatMap((width) => [true, false].flatMap((cut) => DEPTHS.map((depth) => ({ depth, cut, judge, width })))));
    const key = (c: Setup) => JSON.stringify([c.depth, c.cut, c.judge, c.width]), at = enter(restore(), 'build');
    const said = new Map<string, { passed: boolean; summary: string }>();
    for (const setup of all) {
      said.set(key(setup), await verdict({ ...at, setup }, 'build')!);
      // half a minute of work: the test runner wants to hear from it in between
      await new Promise((r) => setTimeout(r));
    }
    expect(all.length).toBe(TRIED);
    expect(all.filter((c) => said.get(key(c))!.passed).map(key).sort()).toEqual(PASSING.map(key).sort());
    expect(PASSING.length).toBe(PASSED);
    for (const c of PASSING) expect(c.cut && c.judge === 'net' && c.width >= 8 && c.depth >= 5, key(c)).toBe(true);

    /** Does what the page says. Where it offers two ways, both must exist; the first one is taken. */
    const follow = (c: Setup): Setup => {
      const { summary } = said.get(key(c))!, wide = WIDTHS.indexOf(c.width as (typeof WIDTHS)[number]);
      const ways: Setup[] = [];
      if (summary.includes('剪枝的闸拉上')) ways.push({ ...c, cut: true });
      if (summary.includes('看浅一点')) ways.push({ ...c, depth: c.depth - 1 });
      if (/会打分的网络|换成价值网络/.test(summary)) ways.push({ ...c, judge: 'net' });
      if (summary.includes('多留几种')) ways.push({ ...c, width: WIDTHS[wide - 1] });
      if (summary.includes('再看深一步')) ways.push({ ...c, depth: c.depth + 1 });
      expect(ways.length, `${key(c)}: ${summary}`).toBe(1);
      expect(said.has(key(ways[0])), `${key(c)}: ${summary}`).toBe(true);
      // a move that is said to be cut off really is, and the puzzle really needs it
      const [, keep, number, rods] = summary.match(/只留 (\d+) 种走法，第 (\d) 题该走的 (.+) 被剪在外面/) ?? [];
      if (number) {
        const p = PUZZLES[+number - 1], odds = oddsAt(p.moves, +keep);
        expect(p.answers.map(rodName).join(' 或 ')).toBe(rods);
        expect(p.answers.some((r) => odds[r].kept)).toBe(false);
      }
      return ways[0];
    };
    for (const start of all) {
      let c = start, n = 0;
      while (!said.get(key(c))!.passed && n < 16) (c = follow(c)), (n += 1);
      expect(said.get(key(c))!.passed, `${key(start)} ends at ${key(c)}`).toBe(true);
    }
  });
});

describe('the application', () => {
  const start = enter(restore(), 'play');
  /** Plays on until the player is asked again. */
  const machine = (s: TreeState) => run(s, { type: 'settle' }, { type: 'land' });
  it('plays a whole game against the player and lets them look at what it thought', () => {
    let s = run(start, { type: 'look', value: 2 });
    expect(s.stage).toBe('yours');
    s = run(s, { type: 'drop', rod: 5 });
    expect(s).toMatchObject({ stage: 'thinking', moves: [5], job: { kind: 'reply', look: 2 } });
    // nothing can be moved while it thinks
    expect(run(s, { type: 'drop', rod: 6 })).toBe(s);
    s = run(s, { type: 'settle' });
    expect(s.stage).toBe('growing');
    const t = thoughtOf(s)!;
    s = run(s, { type: 'land' });
    expect(s.moves).toEqual([5, t.rod]);
    expect(verdict(s, 'play')).toBeNull();
    // look at the second best answer: the real one leaves the rack for as long
    const other = choices(t.tree!)[1];
    s = run(s, { type: 'pick', id: other });
    expect(boardOf(s, 'play')).toEqual({ moves: [5], ghost: [t.tree!.rod[other]] });
    const best = choices(t.tree!)[0], below = choices(t.tree!, best)[0];
    s = run(s, { type: 'pick', id: below });
    expect(boardOf(s, 'play')).toEqual({ moves: [5, t.rod], ghost: [t.tree!.rod[below]] });
    s = run(s, { type: 'pick', id: null }, { type: 'pick', id: 1e6 });
    expect(s.picked).toBeNull();
    // the machine plays against itself until the end
    while (s.stage !== 'over') s = machine(run(s, { type: 'drop', rod: think(s.moves, METHODS.value, { depth: 3, budget: 4000 }).rod }));
    expect(outcome(s.moves).over).toBe(true);
    expect(verdict(s, 'play')).toMatchObject({ passed: true });
    const back = run(s, { type: 'undo' });
    expect(back.stage).toBe('yours');
    expect(sideOf(back.moves)).toBe(back.mine);
  });
  it('lets the machine begin, and joins a game half way that can be won', () => {
    const s = run(start, { type: 'start', how: 'machine' });
    expect(s).toMatchObject({ mine: 1, stage: 'thinking' });
    expect(machine(s)).toMatchObject({ stage: 'yours', moves: [expect.any(Number)] });
    const half = run(start, { type: 'start', how: 'half' });
    expect(half).toMatchObject({ mine: 0, stage: 'yours', moves: HALF });
    expect(winningMoves(HALF, 7).length).toBeGreaterThan(0);
    expect(winningMoves(HALF, 5)).toEqual([]);
  });
  it('asks for a guess first and shows each exhibit once it was computed', () => {
    let s = enter(restore(), 'inspect');
    // nothing is revealed before a guess, and a guess can be taken back
    expect(s.guess).toEqual({ left: null, deepest: null });
    expect(run(s, { type: 'reveal' })).toBe(s);
    s = run(s, { type: 'guessLeft', value: 50 }, { type: 'guessLeft', value: null });
    expect(run(s, { type: 'reveal' })).toBe(s);
    s = run(s, { type: 'guessLeft', value: 50 }, { type: 'reveal' });
    expect(s.shown.same).toBe(false);
    s = run(s, { type: 'settle' });
    expect(s.shown.same).toBe(true);
    expect(sameOf(s)!.cut.last).toBeLessThan(sameOf(s)!.full.last);
    // a guess stays what it was
    expect(run(s, { type: 'guessLeft', value: 15 })).toBe(s);
    s = run(s, { type: 'probe', probe: 'force' });
    expect(run(s, { type: 'reveal' })).toBe(s);
    s = run(s, { type: 'guessDeepest', id: 'full' }, { type: 'reveal' }, { type: 'settle' });
    expect(forceOf(s)!.policy.depth).toBeGreaterThan(forceOf(s)!.full.depth);
    // breaking it is part of the task: holding from the start is not enough
    s = run(s, { type: 'probe', probe: 'narrow' }, { type: 'keep', value: 16 }, { type: 'duel' }, { type: 'settle' }, { type: 'land' });
    expect(s).toMatchObject({ duel: 'held', shown: { narrow: false } });
    s = run(s, { type: 'keep', value: 2 }, { type: 'duel' }, { type: 'settle' }, { type: 'land' });
    expect(s.duel).toBe('strike');
    const wrong = [...Array(16).keys()].find((r) => r !== NARROW.block && heights(boardOf(s, 'inspect').moves)[r] < 4)!;
    expect(run(s, { type: 'strike', rod: wrong })).toMatchObject({ duel: 'strike', miss: wrong });
    s = run(s, { type: 'strike', rod: NARROW.block });
    expect(s).toMatchObject({ duel: 'lost', broke: true });
    expect(outcome(boardOf(s, 'inspect').moves).winner).toBe(0);
    expect(verdict(s, 'inspect')).toBeNull();
    s = run(s, { type: 'keep', value: 16 }, { type: 'duel' }, { type: 'settle' }, { type: 'land' });
    expect(verdict(s, 'inspect')).toMatchObject({ passed: true });
  });
  it('judges a setting by what it does, not by what it is', { timeout: 60_000 }, async () => {
    let s = enter(restore(), 'build');
    const bare = await verdict(s, 'build')!;
    expect(bare).toMatchObject({ passed: false });
    expect(bare.checks[2].passed).toBe(false);
    s = run(s, { type: 'set', patch: { ...PASSING[0], judge: 'dice' } });
    expect((await verdict(s, 'build')!).summary).toContain('乱打分');
    s = run(s, { type: 'set', patch: PASSING[0] }, { type: 'trial' }, { type: 'settle' });
    expect(findings(trialOf(s)!).every((f) => f.passed)).toBe(true);
    const done = await verdict(s, 'build')!;
    expect(done.passed).toBe(true);
    expect(done.checks.every((c) => c.passed)).toBe(true);
  });
  it.each(['play', 'inspect', 'build'])('finishes the act by its own demonstration: %s', { timeout: 60_000 }, async (act) => {
    let s = enter(restore(), act);
    const script = tree.autoSolve(s, act);
    for (const { action } of script) s = reduce(s, action);
    expect((await verdict(s, act))?.passed).toBe(true);
    expect(script.filter((a) => a.caption).every((a) => !/[·→]/.test(a.caption!))).toBe(true);
    expect(script.reduce((ms, a) => ms + a.delayMs, 0)).toBeLessThan(95_000);
  });
  /** A game against somebody who plays like the machine, only shallower, to the end. */
  const finished = (look: number) => {
    let s = run(start, { type: 'start', how: 'half' }, { type: 'look', value: look });
    while (s.stage !== 'over') s = run(s, { type: 'drop', rod: winningMoves(s.moves, 7)[0] ?? think(s.moves, METHODS.value, { depth: 2, budget: 4000 }).rod }, { type: 'settle' }, { type: 'land' });
    return s;
  };
  it('brings the last tree back when the player returns to a game, finished or not', () => {
    for (const s of [finished(3), machine(run(start, { type: 'look', value: 2 }, { type: 'drop', rod: 5 }))]) {
      const t = thoughtOf(s)!, away = enter(s, 'inspect');
      expect(away.job).toBeNull();
      let back = enter(away, 'play');
      expect(back).toMatchObject({ stage: s.stage, moves: s.moves, job: { kind: 'reply' } });
      // nothing is claimed before the answer is there
      expect(thoughtOf(back)).toBeNull();
      expect(verdict(back, 'play')).toBeNull();
      back = run(back, { type: 'settle' });
      expect(back).toMatchObject({ stage: s.stage, moves: s.moves, job: null, seen: s.seen });
      expect(thoughtOf(back)).toEqual(t);
      back = run(back, { type: 'pick', id: choices(t.tree!)[0] });
      expect(back.peeked).toBe(true);
      expect(Boolean(verdict(back, 'play'))).toBe(s.stage === 'over');
      // the same after a reload, from the draft alone
      const loaded = run(enter(restore(JSON.parse(JSON.stringify(serialize(s)))), 'play'), { type: 'settle' });
      expect(thoughtOf(loaded)).toEqual(t);
    }
  });
  it('shows no tree that did not lead to the bead on the rack', () => {
    const r = randomOf(9);
    let same = 0, other = 0;
    for (let k = 0; k < 12; k += 1) {
      const s = machine(run(start, { type: 'look', value: 1 }, { type: 'drop', rod: Math.floor(r() * 16) }));
      const loaded = run(enter(restore({ ...serialize(s), look: 4 }), 'play'), { type: 'settle' }), t = thoughtOf(loaded);
      if (t) same += 1, expect(t.rod).toBe(s.moves[1]);
      else other += 1;
      expect(loaded).toMatchObject({ stage: 'yours', job: null, moves: s.moves });
    }
    expect(other).toBeGreaterThan(0);
    expect(same + other).toBe(12);
    // nobody here thought about the beads the half-played game begins with
    expect(given(HALF)).toBe(HALF.length);
    expect(enter(run(start, { type: 'start', how: 'half' }), 'play').job).toBeNull();
    expect(given(HALF.slice(0, 5))).toBe(0);
  });
  it('has a tree again after a move is taken back, and looks at the rack when a bead falls', () => {
    let s = machine(run(start, { type: 'drop', rod: 5 }));
    const first = thoughtOf(s);
    s = run(machine(run(s, { type: 'up', value: true }, { type: 'drop', rod: 6 })), { type: 'undo' });
    expect(s).toMatchObject({ stage: 'yours', up: false, job: { kind: 'reply' } });
    expect(s.moves.length).toBe(2);
    expect(thoughtOf(run(s, { type: 'settle' }))).toEqual(first);
    // the player need not wait for it
    expect(run(s, { type: 'drop', rod: 6 }).stage).toBe('thinking');
    expect(run(s, { type: 'up', value: true }, { type: 'drop', rod: 6 }).up).toBe(false);
  });
  it('counts only what was thought through as right', () => {
    const attempts = work({ kind: 'trial', setup: { ...PASSING.find((c) => c.width === 16)!, depth: 6 } });
    const late = attempts.filter((a) => a.thought.short).length, [win, hold, nodes] = findings(attempts);
    expect(late).toBeGreaterThan(0);
    // as many as there are green lamps
    const lamps = (kind: string) => attempts.filter((a, i) => a.right && PUZZLES[i].kind === kind).length;
    expect(win.detail).toContain(`走对 ${lamps('win')} 题`);
    expect(hold.detail).toContain(`走对 ${lamps('hold')} 题`);
    expect(lamps('win') + lamps('hold')).toBeLessThanOrEqual(8 - late);
    expect(nodes.detail).toContain(`${late} 题没看完`);
  });
  it('takes up its work where it was left, and survives a damaged draft', () => {
    let s = run(start, { type: 'start', how: 'half' }, { type: 'look', value: 4 });
    s = { ...s, peeked: true, broke: true, setup: PASSING[0], keep: 6 };
    const again = enter(restore(JSON.parse(JSON.stringify(serialize(s)))), 'play');
    expect(serialize(again)).toEqual(serialize(s));
    for (const bad of [null, 7, [], { v: 2 }, { v: 1, moves: [0, 0, 0, 0, 0], mine: 9, look: 77, setup: { depth: -1, judge: 'x', width: 3 }, guess: null, shown: 4 }]) {
      const r = enter(restore(bad), 'play');
      expect(r).toMatchObject({ moves: [], mine: 0, look: 3, stage: 'yours', guess: { left: null, deepest: null }, setup: { depth: 4, cut: false, judge: 'none', width: 16 } });
    }
    // left while the machine was thinking: it thinks again
    const mid = run(start, { type: 'drop', rod: 3 });
    expect(enter(restore(JSON.parse(JSON.stringify(serialize(mid)))), 'play')).toMatchObject({ stage: 'thinking', moves: [3] });
    expect(enter(mid, 'inspect').job).toBeNull();
  });
  it('writes scores the way they are meant', () => {
    expect(scoreText(420)).toBe('+0.42');
    expect(scoreText(-30)).toBe('−0.03');
    expect(scoreText(0)).toBe('0.00');
    expect(scoreText(WIN - 3)).toBe('3 步内机器赢');
    expect(scoreText(2 - WIN)).toBe('2 步内你赢');
    // further down the tree some of those moves have been made
    expect(scoreText(2 - WIN, 1)).toBe('再走 1 步你就赢');
    expect(scoreText(2 - WIN, 2)).toBe('你已经赢了');
    expect(scoreText(WIN - 3, 3)).toBe('机器已经赢了');
  });
  it('counts a win from the position that is looked at, and does not claim one that is only a bound', () => {
    const s = finished(4), tree = thoughtOf(s)!.tree!;
    let ends = 0;
    for (let id = 1; id < tree.parent.length; id += 1) {
      if (tree.state[id] !== SEEN) continue;
      const g = [...s.seen!.from, ...waysTo(tree, id)], { over, winner } = outcome(g);
      if (over && winner !== null) ends += 1, expect(knows(tree, id)).toBe(winner === s.mine ? '你已经赢了' : '机器已经赢了');
      else expect(knows(tree, id)).not.toContain('已经');
    }
    expect(ends).toBeGreaterThan(0);
    const one = (score: number, bound: number): Tree => ({ parent: Int32Array.of(-1, 0), rod: Int8Array.of(-1, 5), ply: Uint8Array.of(0, 1), score: Int16Array.of(0, score), bound: Uint8Array.of(0, bound), state: Uint8Array.of(0, 0) });
    expect(knows(one(WIN - 5, AT_MOST), 1)).toBe('没看完，胜负说不准');
    expect(knows(one(5 - WIN, AT_MOST), 1)).toBe('再走 4 步你就赢');
    expect(knows(one(420, AT_MOST), 1)).toBe('分数至多 +0.42');
    expect([one(420, AT_MOST), one(-420, AT_MOST), one(-420, AT_LEAST), one(420, EXACT)].map((t) => unsure(t, 1))).toEqual([true, false, true, false]);
  });
});

describe('the dome', () => {
  it('keeps every position on the dome, above the town, and finds it again', () => {
    for (const t of [work({ kind: 'reply', moves: HALF, look: 5 }).tree!, work({ kind: 'same', at: 0 }).tree]) {
      const p = plant(t, PLOT, 3);
      expect(t.parent.length).toBeLessThanOrEqual(DRAWN);
      for (let i = 0; i < p.count; i += 1) {
        const [x, y, z] = [p.at[i * 3], p.at[i * 3 + 1], p.at[i * 3 + 2]];
        expect(Math.hypot(x, y - DOME.y, z)).toBeCloseTo(DOME.radius - 0.5, 3);
        expect(y).toBeGreaterThan(DOME.rim + 1.6);
      }
      const first = [...t.parent.keys()].filter((i) => t.parent[i] === 0 && t.state[i] === SEEN);
      for (const i of first) expect(nearest(p, t, p.at[i * 3], p.at[i * 3 + 1], p.at[i * 3 + 2], 1)).toBe(i);
      // the light reaches the positions in the order they were looked at
      const lit = [...t.parent.keys()].filter((i) => t.state[i] === SEEN).map((i) => p.times[i * 3 + 1]);
      expect(lit.every((v, k) => !k || v >= lit[k - 1])).toBe(true);
      expect(Math.max(...lit)).toBeLessThanOrEqual(3 + 1e-4);
      for (let i = 0; i < p.count; i += 1) expect(p.times[i * 3 + 2] >= 0).toBe(t.state[i] !== SEEN);
    }
  });
  it('drops a bead with weight: down, one small bounce, still', () => {
    expect(fallen(2, 0)).toBe(2);
    expect(fallen(2, 0.2)).toBeLessThan(2);
    const down = Math.sqrt(4 / 26);
    expect(fallen(2, down)).toBeCloseTo(0, 6);
    expect(fallen(2, down * 1.2)).toBeGreaterThan(0.02);
    expect(fallen(2, down * 1.2)).toBeLessThan(0.2);
    expect(fallen(2, 3)).toBe(0);
  });
});

describe('down to the gates', () => {
  it('follows one comparison of the player’s own game', { timeout: 30_000 }, async () => {
    const adder = await loadAdder();
    let s = enter(restore(), 'play');
    for (const rod of [5, 10, 6]) s = run(s, { type: 'drop', rod: heights(s.moves)[rod] < 4 ? rod : 1 }, { type: 'settle' }, { type: 'land' });
    for (const state of [enter(restore(), 'inspect'), s, enter(s, 'build')]) {
      const t = trace(state)!, [a, one, b, minus] = t.terms.map((x) => x.value);
      expect([one, minus]).toEqual([1, -1]);
      expect(a - b).toBeLessThanOrEqual(0);
      expect((t.add.a + t.add.b) & 0xffff).toBe(t.add.sum & 0xffff);
      expect((t.add.sum << 16) >> 16).toBe(a - b);
      expect(t.steps.at(-1)!.regs[6]).toBe(a - b);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum & 0xffff);
      expect(t.note.length).toBeGreaterThan(10);
    }
    expect(trace(enter(restore(), 'inspect'))!.lead).toContain('你还没下过棋');
    expect(trace(s)!.lead).toContain('你这盘棋');
    // the two scores really stand in the tree of that search
    const t = thoughtOf(s)!;
    if (t.refuted) expect(trace(s)!.terms.map((x) => Math.abs(x.value))).toContain(Math.abs(t.refuted.score));
  });
  it('says of a comparison only what is true of it', { timeout: 60_000 }, () => {
    const lead = (s: TreeState) => trace(s)!.lead, count = (s: TreeState) => trace(s)!.note.match(/看了 ([\d,]+) 个局面/)![1];
    const seen = new Set<string>();
    for (const [how, look] of [['half', 1], ['half', 2], ['half', 3], ['me', 1], ['me', 2], ['me', 3]] as const) {
      let s = run(enter(restore(), 'play'), { type: 'start', how }, { type: 'look', value: look });
      // what the machine really looked at in this game, move by move, where it had something to compare
      const real: string[] = [];
      for (let k = 0; k < 4 && s.stage !== 'over'; k += 1) {
        s = run(s, { type: 'drop', rod: winningMoves(s.moves, 5)[0] ?? think(s.moves, METHODS.value, { depth: 2, budget: 4000 }).rod }, { type: 'settle' }, { type: 'land' });
        if (thoughtOf(s)?.refuted) real.push(thousands(thoughtOf(s)!.nodes));
      }
      for (const state of [s, enter(s, 'inspect'), enter(restore(serialize(s)), 'build')]) {
        if (real.length) {
          expect(lead(state), `${how} ${look}`).toMatch(/^机器想你这盘棋的时候/);
          expect(real).toContain(count(state));
        } else expect(lead(state), `${how} ${look}`).toMatch(/^把你这盘棋里的一步拿出来，让机器往前看 3 步重新想一遍/);
        seen.add(lead(state).slice(0, 4));
      }
      if (look === 1) expect(real).toEqual([]);
    }
    // both happen
    expect(seen.size).toBe(2);
  });
});
