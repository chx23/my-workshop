import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUDGET, EXAM, examRound, report } from '../../src/apps/arm/engine/exam.ts';
import { isFinished, push, sharesOf, totalOps, type Controller, type Round } from '../../src/apps/arm/engine/controller.ts';
import { photograph, sample } from '../../src/apps/arm/engine/ink.ts';
import { joints, REACH, reachOf } from '../../src/apps/arm/engine/joints.ts';
import { judgeEach, judgeTogether } from '../../src/apps/arm/engine/judge.ts';
import { read, READER_IDS, READER_OPS, REPORT, type ReaderId } from '../../src/apps/arm/engine/readers.ts';
import { BRAIN_IDS, galaxy, rank, REACHABLE, search, shuffle, STATES, unrank } from '../../src/apps/arm/engine/solver.ts';
import { enter, reduce, restore, serialize, STOPS, verdict, type ArmState } from '../../src/apps/arm/model.ts';
import { trace } from '../../src/apps/arm/trace.ts';
import arm from '../../src/apps/arm/index.tsx';
import { optimalSolutionLength } from '../../src/worlds/ai/engine/search/treeSearch.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8'));
const largestGap = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])));

describe('digit readers against the training side', () => {
  const f = fixture('arm-readers') as { label: number[]; image: string[]; convA: number[]; convB: number[] } & Record<ReaderId, number[][]>;
  const images = f.image.map((s) => Float32Array.from(Buffer.from(s, 'base64'), (v) => v / 255));
  it.each(READER_IDS)('%s gives the same ten scores', (id) => {
    images.forEach((image, i) => expect(largestGap(read(id, image).scores, f[id][i]), `picture ${i}`).toBeLessThan(1e-3));
  });
  it('agrees on the layers in between', () => {
    images.forEach((image, i) => {
      const [a, b] = read('conv', image).layers.map((l) => l.values.reduce((s, v) => s + v, 0));
      expect(Math.abs(a / f.convA[i] - 1)).toBeLessThan(1e-4);
      expect(Math.abs(b / f.convB[i] - 1)).toBeLessThan(1e-4);
    });
  });
  it('agrees on the packed exam pictures', () => {
    const want = fixture('arm-exam') as Record<ReaderId, number[][][]>;
    for (const id of READER_IDS) want[id].forEach((board, i) => board.forEach((p, d) => expect(largestGap(sharesOf(id, EXAM[i].pictures[d]), p), `${id} ${i} ${d + 1}`).toBeLessThan(1e-3)));
  });
  it('publishes its measured accuracy', () => {
    expect(REPORT.test).toBe(10_000);
    expect(REPORT.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it('reads the sample hand, whatever its slant', () => {
    for (let d = 1; d <= 8; d += 1) for (let v = 0; v < 6; v += 1) for (const id of ['small', 'conv'] as const) expect(judgeEach([sharesOf(id, photograph(sample(d, v)))]).digits[0], `${id} ${d}/${v}`).toBe(d);
  });
});

describe('judging eight tiles together', () => {
  const noise = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  it('finds the best and second best of all orderings', () => {
    const rnd = noise(7);
    for (let round = 0; round < 4; round += 1) {
      const p = Array.from({ length: 8 }, () => {
        const raw = Array.from({ length: 8 }, () => rnd() ** 3 + 1e-4);
        const sum = raw.reduce((s, v) => s + v, 0);
        return raw.map((v) => v / sum);
      });
      let best = -Infinity, second = -Infinity, digits: number[] = [];
      const walk = (t: number, used: number, score: number, own: number[]) => {
        if (t === 8) {
          if (score > best) (second = best), (best = score), (digits = own);
          else if (score > second) second = score;
          return;
        }
        for (let d = 0; d < 8; d += 1) if (!(used & (1 << d))) walk(t + 1, used | (1 << d), score + Math.log(p[t][d]), [...own, d + 1]);
      };
      walk(0, 0, 0, []);
      const got = judgeTogether(p);
      expect(got.digits).toEqual(digits);
      expect(got.sure).toBeCloseTo(1 / (1 + Math.exp(second - best)), 9);
    }
  });
  it('repairs a digit read twice', () => {
    const p = Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, d): number => (d === i ? 0.93 : 0.01)));
    p[4] = [0.01, 0.01, 0.01, 0.01, 0.3, 0.64, 0.01, 0.01];
    expect(judgeEach(p).repeated).toEqual([6]);
    expect(judgeTogether(p).digits).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('searching the board', () => {
  it('ranks and unranks boards', () => {
    for (let r = 0; r < STATES; r += 977) expect(rank(unrank(r))).toBe(r);
  });
  it('finds shortest solutions with every brain, like the course engine', () => {
    for (let i = 0; i < 6; i += 1) {
      const start = shuffle(100 + i * 37, 12 + i * 3);
      const want = optimalSolutionLength(start as never);
      const found = BRAIN_IDS.map((b) => search(start, b));
      for (const f of found) {
        expect(f.found).toBe(true);
        expect(f.cells).toHaveLength(want!);
        expect(isFinished(f.cells.reduce<readonly number[]>(push, start))).toBe(true);
      }
      expect(found[2].expanded).toBeLessThanOrEqual(found[1].expanded);
      expect(found[1].expanded).toBeLessThanOrEqual(found[0].expanded);
    }
  });
  it('gives up on a board that cannot be solved, after trying all of its half', () => {
    const r = search([2, 1, 3, 4, 5, 6, 7, 8, 0], 'distance');
    expect(r.found).toBe(false);
    expect(r.expanded).toBe(REACHABLE);
    expect(galaxy([1, 2, 3, 4, 5, 6, 7, 8, 0]).state).toHaveLength(REACHABLE);
  });
});

describe('arm joints', () => {
  it('puts the fingertip where it was asked to', () => {
    for (let x = -3; x <= 3; x += 0.75) for (let z = 1.6; z <= 5.4; z += 0.6) for (let y = 0.3; y <= 3; y += 0.9) {
      if (Math.hypot(Math.hypot(x, z), y + REACH.tool - REACH.shoulder) > REACH.upper + REACH.fore - 0.05) continue;
      const got = reachOf(joints(x, y, z));
      expect(Math.hypot(got[0] - x, got[1] - y, got[2] - z)).toBeLessThan(1e-9);
    }
  });
});

describe('the three acts', () => {
  const play = (act: string, from: ArmState = enter(restore(), act)) => arm.autoSolve(from, act).reduce((s, step) => reduce(s, step.action), from);
  it.each(['play', 'inspect', 'build'])('%s: the demonstration passes the real check', async (act) => {
    // the acts that are watched have no verdict at all until they are over
    expect((await verdict(enter(restore(), act), act))?.passed ?? false).toBe(false);
    expect((await verdict(play(act), act))?.passed).toBe(true);
  });
  it('the exam asks for the cheap eye, the rule, the best brain and some doubt', () => {
    const passing: string[] = [];
    for (const eye of READER_IDS) for (const rule of [false, true]) for (const brain of BRAIN_IDS) for (const stop of STOPS) {
      const c: Controller = { eye, rule, brain, stop };
      const rounds: Round[] = [];
      let work = 0;
      for (let i = 0; i < EXAM.length; i += 1) {
        const r = examRound(i, c);
        rounds.push(r);
        work += totalOps(r);
        // already lost: a failed board, or more work than twelve boards may cost together
        if ((r.ending !== 'done' && r.ending !== 'asked') || work > BUDGET * EXAM.length) break;
      }
      if (report(rounds).passed) passing.push(`${eye} ${rule} ${brain} ${stop}`);
    }
    expect(passing).toEqual([0.6, 0.7, 0.8, 0.9, 0.95].map((s) => `small true distance ${s}`));
  }, 60_000);
  it('restores its own drafts and shrugs off damaged ones', () => {
    const s = play('build', play('play'));
    const back = restore(JSON.parse(JSON.stringify(serialize(s))));
    expect(back.ink).toEqual(s.ink);
    expect(back.parts).toEqual(s.parts);
    for (const junk of [null, 4, { v: 2 }, { v: 1, ink: 'x', board: [1, 1], parts: { eye: 'third', stop: 9 }, guess: { tilt: NaN }, shown: 1 }]) expect(() => reduce(enter(restore(junk), 'play'), { type: 'sampleAll' })).not.toThrow();
    expect(restore({ v: 1, parts: { eye: 'third', stop: 9 } }).parts).toEqual(restore().parts);
  });
  it('takes guesses only while the answer is still open, forgets them with the question, and saves none', () => {
    let s = reduce(reduce(enter(restore(), 'play'), { type: 'sampleAll' }), { type: 'shuffle' });
    s = reduce(s, { type: 'bet', on: { steps: 14, saved: true } });
    expect(s.bet).toEqual({ steps: 14, saved: null, done: null });
    expect(serialize(s)).toEqual(serialize({ ...s, bet: restore().bet }));
    const started = reduce(s, { type: 'start' });
    expect(started.bet.steps).toBe(14);
    expect(reduce(started, { type: 'bet', on: { steps: 2 } })).toBe(started);
    expect(reduce(s, { type: 'shuffle' }).bet.steps).toBeNull();
    let b = reduce(reduce(enter(s, 'build'), { type: 'eye', eye: 'small' }), { type: 'brain', brain: 'distance' });
    b = reduce(b, { type: 'bet', on: { done: 9 } });
    expect(b.bet).toEqual({ steps: null, saved: null, done: 9 });
    expect(reduce(b, { type: 'exam' }).bet.done).toBe(9);
    expect(reduce(b, { type: 'stop', value: 0.8 }).bet.done).toBeNull();
  });
  it('says only what was measured: half the tilted digits, an eighth of the work, thirty-one pushes at most', () => {
    const at = (id: ReaderId, deg: number) => REPORT.tilt[id][REPORT.tilt.degrees.indexOf(deg)];
    expect(at('template', 5)).toBeGreaterThan(0.8);
    expect(at('template', 30)).toBeLessThan(0.5);
    expect(at('small', 30)).toBeGreaterThan(0.7);
    const cost = (c: Controller) => report(EXAM.map((_, i) => examRound(i, c)));
    const cheap = cost({ eye: 'small', rule: true, brain: 'distance', stop: 0.8 }), dear = cost({ eye: 'conv', rule: false, brain: 'distance', stop: 0 });
    expect(cheap.endings.filter((e) => e === 'done')).toHaveLength(11);
    expect(dear.endings.filter((e) => e === 'done')).toHaveLength(12);
    expect(Math.round(dear.average / cheap.average)).toBe(8);
    // the rings come in order, so the last board is as far away as any
    expect(galaxy([1, 2, 3, 4, 5, 6, 7, 8, 0]).depth.at(-1)).toBe(31);
  });
  it('follows one product down to the gates', async () => {
    const t = trace(play('play'))!;
    expect(t.note).toContain(READER_OPS.small.toLocaleString('en-US'));
    const [x1, w1, x2, w2] = t.terms.map((v) => v.value);
    const sum = x1 * w1 + x2 * w2;
    expect((t.add.sum << 16) >> 16).toBe(sum);
    expect(t.steps[t.steps.length - 1].regs[7]).toBe(sum);
    expect((await loadAdder()).probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
  });
});
