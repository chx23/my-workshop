/**
 * Finds and checks the positions of the application 「剪掉棋树」.
 *
 *   node scripts/train/tree.exam.ts            # four threads, about six minutes
 *
 * Games between two careless players give the candidates (400, and 5,000 more only for the rare threats
 * that the policy network overlooks). A proof search (engine/prove.ts, no network) finds which moves are
 * right; only positions with one right move, or two, are kept. What was found with SIFT moves is then
 * looked at again with CHECKED moves: a move that only loses more slowly, or a second way to win that
 * takes longer, puts the position out. Then every setting the player can choose is tried on every
 * candidate, and eight puzzles are picked so that several different settings solve them all, the plainly
 * wrong ones do not, and the answers are not the same rod again and again.
 * Writes src/apps/tree/engine/exam.json; the same bytes every time, however many threads share the work.
 */
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { Grid } from '../../src/apps/tree/engine/board.ts';
import { BUDGET, DEPTHS, JUDGES, methodOf, METHODS, WIDTHS, type Setup } from '../../src/apps/tree/engine/methods.ts';
import { policyOf } from '../../src/apps/tree/engine/nets.ts';
import { forces, helpless, holds, safeMoves, winningMoves } from '../../src/apps/tree/engine/prove.ts';
import { randomOf } from '../../src/apps/tree/engine/random.ts';
import { isWin, think } from '../../src/apps/tree/engine/search.ts';

const SEED = 97, SIFT = 11, CHECKED = 15, GAMES = 400, POOL = 44;
const r = randomOf(SEED), started = Date.now();
const say = (...x: unknown[]) => console.log(`${Math.round((Date.now() - started) / 1000)}s`, ...x);

/** Every setting the player can choose, cheapest first. */
const SETUPS: Setup[] = JUDGES.flatMap((judge) => WIDTHS.flatMap((width) => [true, false].flatMap((cut) => DEPTHS.map((depth) => ({ depth, cut, judge, width })))));

/* The slow questions, one position at a time: they are spread over four threads. */
type Ask = { readonly kind: 'four' | 'safe' | 'setups' | 'narrow' | 'win' | 'hold'; readonly moves: number[]; readonly answers?: readonly number[]; readonly block?: number };
const KEEPS = [1, 2, 3, 4, 6, 8, 12, 16];
function reply({ kind, moves, answers, block }: Ask): unknown {
  if (kind === 'setups') return SETUPS.map((s) => {
    const t = think(moves, methodOf(s), { depth: s.depth, budget: BUDGET });
    return !t.short && answers!.includes(t.rod);
  });
  // whether the answers of the first look are still all of them
  if (kind === 'win') return winningMoves(moves, CHECKED).join() === answers!.join();
  if (kind === 'hold') return answers!.every((rod) => holds(moves, rod, CHECKED));
  if (kind === 'safe') return safeMoves(moves, CHECKED);
  if (kind === 'narrow') {
    if (!holds(moves, block!, SIFT)) return null;
    return KEEPS.map((width) => {
      const { rod, score } = think(moves, { ...METHODS.policy, guide: width < 16, width }, { depth: 5, budget: BUDGET });
      return { rod, score };
    });
  }
  const t = (['full', 'cut', 'value', 'policy'] as const).map((id) => think(moves, METHODS[id], { depth: 64, budget: BUDGET }));
  const depths = t.map((x) => x.depth), [a, b, c, d] = depths;
  if (!(a < b && b <= c + 1 && d > b && d > c) || t.slice(0, 2).some((x) => isWin(x.score))) return { depths };
  const safe = safeMoves(moves, SIFT);
  if (!safe.includes(t[2].rod) || !safe.includes(t[3].rod)) return { depths };
  return { depths, show: { moves, depths, rods: t.map((x) => x.rod), wrong: t.slice(0, 2).filter((x) => !safe.includes(x.rod)).length } };
}
/** The answers in the order of the questions, however the threads share them. */
function answers<T>(asks: readonly Ask[]): Promise<T[]> {
  return new Promise((done) => {
    const out: T[] = [];
    let next = 0, open = asks.length;
    for (let t = 0; t < 4; t += 1) {
      const w = new Worker(new URL(import.meta.url));
      const give = () => (next < asks.length ? w.postMessage([next, asks[next++]]) : void w.terminate());
      w.on('message', ([i, x]: [number, T]) => {
        out[i] = x;
        if ((open -= 1) === 0) done(out);
        give();
      });
      give();
    }
  });
}

/** The best one that also stands the longer look. The slow proof is only asked for until one does. */
async function firstOf<T, R>(list: readonly T[], look: (x: T) => Promise<R | null>): Promise<R> {
  for (const x of list) {
    const r = await look(x);
    if (r) return r;
  }
  throw new Error('no position holds');
}

if (!isMainThread) parentPort!.on('message', ([i, ask]: [number, Ask]) => parentPort!.postMessage([i, reply(ask)]));
else await main();

async function main() {
interface Found { moves: number[]; kind: 'win' | 'hold'; answers: number[]; within: number }
const found: Found[] = [];
interface Blind { moves: number[]; rank: number; block: number }
const blind: Blind[] = [];
const quiet: number[][] = [];

for (let n = 0; n < GAMES; n += 1) {
  const moves: number[] = [], g = new Grid();
  while (g.count < 40) {
    const free = [...Array(16).keys()].filter((k) => g.tall[k] < 4);
    const pick = g.count < 6 || r() < 0.22 ? free[Math.floor(r() * free.length)] : think(moves, METHODS.value, { depth: 2, budget: 600 }).rod;
    const over = g.play(pick);
    moves.push(pick);
    if (over) break;
    if (g.count < 11 || r() < 0.4) continue;
    const me = g.count & 1, at = (side: number) => free.filter((k) => g.tall[k] < 4 && g.completes(side, k + 16 * g.tall[k]));
    const mine = at(me), yours = at(me ^ 1);
    if (mine.length) continue;
    if (yours.length === 1 && me === 1) {
      // the other side is about to win and there is one way to stop it: does the policy see it?
      const p = policyOf(g), rank = free.filter((k) => g.tall[k] < 4 && p[k] > p[yours[0]]).length;
      if (rank >= 3) blind.push({ moves: [...moves], rank, block: yours[0] });
      continue;
    }
    if (yours.length || r() < 0.45) continue;
    // if the other side could win were it to move now, most moves lose
    g.count += 1;
    const danger = forces(g, 7);
    g.count -= 1;
    if (forces(g, 7)) {
      let within = 3;
      while (!forces(g, within)) within += 2;
      const answers = winningMoves(moves, SIFT);
      if (within >= 3 && answers.length <= 2) found.push({ moves: [...moves], kind: 'win', answers, within });
    } else if (!danger) {
      if (g.count > 13 && g.count < 24) quiet.push([...moves]);
    } else {
      const g2 = safeMoves(moves, 7);
      if (g2.length && g2.length <= 2) {
        const answers = safeMoves(moves, SIFT);
        if (!answers.length || forces(g, SIFT)) continue;
        // how many moves until the most stubborn of the wrong answers is punished
        let within = 1;
        while (safeMoves(moves, within).length > 2) within += 2;
        found.push({ moves: [...moves], kind: 'hold', answers, within: within + 1 });
      }
    }
  }
}
say(`${found.length} puzzles, ${blind.length} overlooked threats, ${quiet.length} quiet positions`);
const count = (k: 'win' | 'hold') => Object.entries(Object.groupBy(found.filter((f) => f.kind === k), (f) => f.within)).map(([w, l]) => `${w}:${l!.length}`).join(' ');
say('win', count('win'), '| hold', count('hold'));
const firm = await answers<boolean>(found.map(({ kind, moves, answers }) => ({ kind, moves, answers })));
found.splice(0, found.length, ...found.filter((_, i) => firm[i]));
say(`${found.length} of them still hold ${CHECKED} moves ahead`);
say('win', count('win'), '| hold', count('hold'));

/* ---------------- the exhibit about a policy that keeps too few moves ---------------- */
// such positions are rare, so many more games are played only to find them
for (let n = 0; n < 5000; n += 1) {
  const moves: number[] = [], g = new Grid();
  while (g.count < 27) {
    const free = [...Array(16).keys()].filter((k) => g.tall[k] < 4);
    const pick = g.count < 6 || r() < 0.22 ? free[Math.floor(r() * free.length)] : think(moves, METHODS.value, { depth: 2, budget: 600 }).rod;
    const over = g.play(pick);
    moves.push(pick);
    if (over) break;
    if (g.count < 11 || (g.count & 1) === 0) continue;
    const wins = (side: number) => free.filter((k) => g.tall[k] < 4 && g.completes(side, k + 16 * g.tall[k]));
    const yours = wins(0);
    if (yours.length !== 1 || wins(1).length) continue;
    const p = policyOf(g), rank = free.filter((k) => g.tall[k] < 4 && p[k] > p[yours[0]]).length;
    if (rank >= 3) blind.push({ moves: [...moves], rank, block: yours[0] });
  }
}
say(`${blind.length} overlooked threats`);
const few = blind.filter((b) => b.moves.length <= 27);
const played = await answers<{ rod: number; score: number }[] | null>(few.map(({ moves, block }) => ({ kind: 'narrow', moves, block })));
const overlooked = few
  .flatMap(({ moves, rank, block }, i) => {
    const plays = played[i];
    if (!plays) return [];
    const falls = plays.filter((p) => p.rod !== block).length;
    // it must fail below some width and hold above it, and be surprised when it falls
    if (plays.some((p, k) => (p.rod !== block) !== k < falls) || falls < 3 || falls > 5) return [];
    return [{ moves, block, rank, falls: KEEPS[falls - 1], score: plays[falls - 1].score, sure: plays.slice(1, falls).every((p) => !isWin(p.score)) }];
  })
  .sort((a, b) => Number(b.sure) - Number(a.sure) || b.score - a.score);
say('narrow', overlooked.length, overlooked.slice(0, 5).map((x) => `${x.moves.length} beads, falls up to ${x.falls}, thinks ${x.score}`));
const narrow = await firstOf(overlooked, async (x) => ((await answers<boolean>([{ kind: 'hold', moves: x.moves, answers: [x.block] }]))[0] ? x : null));
say('narrow holds', narrow.moves.length, narrow.block);

/* ---------------- the exhibit with four methods ---------------- */
interface Show { moves: number[]; depths: number[]; rods: number[]; wrong: number }
const compared = await answers<{ depths: number[]; show?: Show }>([...found.filter((f) => f.kind === 'hold' && f.within >= 6).map((f) => f.moves), ...quiet.slice(0, 420)].map((moves) => ({ kind: 'four', moves })));
const shows = compared
  .flatMap((x) => (x.show ? [x.show] : []))
  .sort((x, y) => y.wrong - x.wrong || y.depths[3] - x.depths[3]);
say('four', shows.length, shows.slice(0, 5).map((x) => JSON.stringify([x.depths, x.rods, x.wrong])));
const four = await firstOf(shows, async (x) => {
  const [safe] = await answers<number[]>([{ kind: 'safe', moves: x.moves }]);
  return safe.includes(x.rods[2]) && safe.includes(x.rods[3]) ? { ...x, safe } : null;
});
say('four holds', JSON.stringify([four.depths, four.rods, four.safe]));
// the exhibit is the most telling position, not a usual one: how deep each method mostly gets, the middle half of all positions
const usual = [0, 1, 2, 3].map((k) => {
  const all = compared.map((x) => x.depths[k]).sort((x, y) => x - y);
  return [all[Math.floor(all.length / 4)], all[Math.ceil((3 * all.length) / 4) - 1]];
});
say('usual depths', compared.length, JSON.stringify(usual), [0, 1, 2, 3].map((k) => (compared.reduce((n, x) => n + x.depths[k], 0) / compared.length).toFixed(1)).join(' '));

/* ---------------- eight puzzles ---------------- */
// a game to join half way: the player moves next and can win, but not at once
const half = found.filter((f) => f.kind === 'win' && f.within === 7 && f.moves.length % 2 === 0 && f.moves.length <= 26).sort((a, b) => b.answers.length - a.answers.length || a.moves.length - b.moves.length)[0];
found.splice(found.indexOf(half), 1);
say('half', half.moves.length, half.answers);
const want: Record<string, number> = { 'win3': 4, 'win5': 10, 'win7': 8, 'hold2': 0, 'hold4': 8, 'hold6': 10, 'hold8': 8 };
const pool: Found[] = [];
for (const f of [...found].sort((a, b) => a.answers.length - b.answers.length)) {
  const key = f.kind + f.within;
  if ((want[key] ?? 0) > 0 && pool.length < POOL) (want[key] -= 1), pool.push(f);
}
say('pool', pool.length);
const solved = await answers<boolean[]>(pool.map((f) => ({ kind: 'setups', moves: f.moves, answers: f.answers })));
say('all settings tried');
const plain = (s: Setup) => s.depth <= 2 || !s.cut || s.judge !== 'net' || s.width <= 2;
let best: { score: number; set: number[]; pass: number[] } | null = null;
for (let k = 0; k < 400_000; k += 1) {
  const set = new Set<number>();
  while (set.size < 8) set.add(Math.floor(r() * pool.length));
  const ids = [...set];
  if (Math.abs(ids.filter((i) => pool[i].kind === 'win').length - 4) > 1) continue;
  const pass = SETUPS.map((_, i) => i).filter((i) => ids.every((p) => solved[p][i]));
  const good = pass.filter((i) => !plain(SETUPS[i]));
  const wide = good.some((i) => SETUPS[i].width === 16), slim = good.some((i) => SETUPS[i].width < 16);
  const variety = new Set(ids.map((i) => pool[i].kind + pool[i].within)).size;
  const rods = new Set(ids.map((i) => pool[i].answers[0])).size;
  const score = (wide ? 6 : 0) + (slim ? 6 : 0) + Math.min(good.length, 7) - 3 * (pass.length - good.length) - Math.max(0, good.length - 12) + variety * 0.5 + rods - ids.filter((i) => pool[i].answers.length > 1).length * 0.2;
  if (!best || score > best.score) best = { score, set: ids, pass };
}
const chosen = best!.set.map((i) => pool[i]).sort((a, b) => (a.kind === b.kind ? a.within - b.within : a.kind === 'win' ? -1 : 1));
say('best', best!.score, chosen.map((c) => `${c.kind}${c.within}(${c.answers.length})`).join(' '));
const passing = best!.pass.map((i) => SETUPS[i]);
for (const s of passing) console.log('  passes', JSON.stringify(s));
for (const s of [{ depth: 5, cut: true, judge: 'none', width: 16 }, { depth: 4, cut: true, judge: 'net', width: 16 }, { depth: 5, cut: true, judge: 'net', width: 16 }, { depth: 6, cut: true, judge: 'net', width: 8 }] as Setup[]) {
  const i = SETUPS.findIndex((x) => JSON.stringify(x) === JSON.stringify(s));
  console.log('  ', JSON.stringify(s), best!.set.map((p) => (solved[p][i] ? '1' : '0')).join(''));
}
// every claim once more, straight from the rules
for (const c of chosen) {
  const g = new Grid(c.moves);
  if (c.kind === 'win' ? !forces(g, c.within) || forces(g, c.within - 2) : helpless(g, SIFT + 1)) throw new Error('a puzzle does not hold');
}
writeFileSync(new URL('../../src/apps/tree/engine/exam.json', import.meta.url), `${JSON.stringify({ seed: SEED, checked: CHECKED, budget: BUDGET, half: half.moves, same: [quiet[0], quiet[Math.floor(quiet.length / 2)], quiet[quiet.length - 1]], puzzles: chosen, passing, tried: SETUPS.length, narrow: { moves: narrow.moves, block: narrow.block, falls: narrow.falls }, four: { moves: four.moves, safe: four.safe, usual, among: compared.length } })}\n`);
say('written');
}
