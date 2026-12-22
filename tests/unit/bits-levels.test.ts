import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { encodeFloat8 } from '../../src/worlds/bits/engine/float8.ts';
import { levels } from '../../src/worlds/bits/index.ts';
import { BITS_LESSONS } from '../../src/worlds/bits/meta.ts';
import D01 from '../../src/worlds/bits/levels/D01.level.tsx';
import { reduceD01, createD01State, gradeD01, serializeD01 } from '../../src/worlds/bits/levels/D01.runtime.ts';
import D02 from '../../src/worlds/bits/levels/D02.level.tsx';
import { D02_ROUNDS, breaksOf, createD02State, gradeD02, patternOf, pickedValue, readable, reduceD02, serializeD02, solvedFind } from '../../src/worlds/bits/levels/D02.runtime.ts';
import D03 from '../../src/worlds/bits/levels/D03.level.tsx';
import D04 from '../../src/worlds/bits/levels/D04.level.tsx';
import D05 from '../../src/worlds/bits/levels/D05.level.tsx';
import D06 from '../../src/worlds/bits/levels/D06.level.tsx';
import SBITS from '../../src/worlds/bits/levels/S-BITS.level.tsx';
import { createSBitsState, parseNumber, reduceSBits } from '../../src/worlds/bits/levels/SBITS.runtime.ts';
import { createD06State, gradeD06, minimalHitRate, reduceD06 } from '../../src/worlds/bits/levels/D06.runtime.ts';
import { RLE_ROUND, createD05State, gradeD05, reduceD05, replayForest, D05_PUZZLES } from '../../src/worlds/bits/levels/D05.runtime.ts';
import { createD04State, gradeD04, parseSize, reduceD04 } from '../../src/worlds/bits/levels/D04.runtime.ts';
import { createD03State, gradeD03, orderSum, reduceD03 } from '../../src/worlds/bits/levels/D03.runtime.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LESSON_MODULES: [string, LevelModule<any, any>][] = [
  ['D01', D01],
  ['D02', D02],
  ['D03', D03],
  ['D04', D04],
  ['D05', D05],
  ['D06', D06],
];

function fold<S, A>(m: LevelModule<S, A>, s: S, actions: A[]): S {
  return actions.reduce((acc, a) => m.reduce(acc, a), s);
}

describe('bits world level contract', () => {
  it('every lesson in meta has a registered loader that resolves to a module with the same id', async () => {
    for (const lesson of BITS_LESSONS) {
      const loader = levels[lesson.id];
      expect(loader, lesson.id).toBeTypeOf('function');
      if (!loader) continue;
      const mod = await loader();
      expect(mod.id).toBe(lesson.id);
    }
  });

  for (const [id, mod] of LESSON_MODULES) {
    describe(id, () => {
      it('auto-solve reaches a state the real engine grades as passed', async () => {
        const g = await gradeAutoSolve(mod);
        expect(g.passed, JSON.stringify(g.checks)).toBe(true);
      });

      it('the initial state does not pass', async () => {
        const g = await mod.grade(mod.createInitialState());
        expect(g.passed).toBe(false);
        expect(g.checks.some((c) => !c.passed)).toBe(true);
      });

      it('demo lasts 15–40 s at 1x and every step has a caption', () => {
        const steps = mod.autoSolve(mod.createInitialState());
        const total = steps.reduce((s, a) => s + a.delayMs, 0);
        expect(total).toBeGreaterThanOrEqual(15_000);
        expect(total).toBeLessThanOrEqual(40_000);
        for (const st of steps) expect(st.caption && st.caption.length > 0).toBe(true);
      });

      it('auto-solve also finishes from the solved state and from a half-done state', async () => {
        const fresh = mod.createInitialState();
        const steps = mod.autoSolve(fresh);
        const half = applyActions(mod, fresh, steps.slice(0, Math.floor(steps.length / 2)));
        const fromHalf = applyActions(mod, half, mod.autoSolve(half));
        expect((await mod.grade(fromHalf)).passed).toBe(true);
        const done = applyActions(mod, fresh, steps);
        const again = applyActions(mod, done, mod.autoSolve(done));
        expect((await mod.grade(again)).passed).toBe(true);
      });

      it('drafts round-trip through JSON and junk drafts fall back to the initial state', async () => {
        const fresh = mod.createInitialState();
        const solved = applyActions(mod, fresh, mod.autoSolve(fresh));
        const draft = JSON.parse(JSON.stringify(mod.serializeDraft!(solved)));
        const back = mod.createInitialState(draft);
        expect((await mod.grade(back)).passed).toBe(true);
        for (const junk of [null, 42, 'x', { round: 99 }, { answers: 'no' }, []]) {
          expect(mod.serializeDraft!(mod.createInitialState(junk))).toEqual(mod.serializeDraft!(fresh));
        }
      });
    });
  }
});

describe('D01 switches', () => {
  it('toggle flips one bit, lock records and moves on, grade uses the unsigned value', () => {
    let s = createD01State();
    s = fold(D01, s, [{ type: 'toggle', bit: 2 }, { type: 'toggle', bit: 1 }]);
    expect(s.pattern).toBe(6);
    s = reduceD01(s, { type: 'lock' });
    expect(s.answers[0]).toBe(6);
    expect(s.target).toBe(1);
    expect(s.pattern).toBe(0);
    s = fold(D01, s, [{ type: 'toggle', bit: 4 }, { type: 'lock' }]);
    const g = gradeD01(s);
    expect(g.checks[0].passed).toBe(true);
    expect(g.checks[1].passed).toBe(false);
    expect(g.checks[1].detail).toContain('少了 3');
    expect(reduceD01(s, { type: 'toggle', bit: 9 })).toBe(s);
  });
});

describe('D01 one more than fits', () => {
  it('runs from 255 round to 0 and says so, without touching the answers', () => {
    let s = fold(D01, createD01State(), [{ type: 'toggle', bit: 0 }, { type: 'addOne' }]);
    expect(s).toMatchObject({ pattern: 2, wrapped: false });
    s = createD01State({ pattern: 255, target: 1, answers: [6, null, null, null] });
    const before = gradeD01(s);
    s = reduceD01(s, { type: 'addOne' });
    expect(s).toMatchObject({ pattern: 0, wrapped: true, target: 1, answers: [6, null, null, null] });
    expect(gradeD01(s)).toEqual(before);
    // a moment to look at, not part of the draft
    expect(serializeD01(s)).toEqual({ pattern: 0, target: 1, answers: [6, null, null, null] });
    expect(reduceD01(s, { type: 'toggle', bit: 3 }).wrapped).toBe(false);
  });
});

describe('D02 ring', () => {
  it('keeps every value covered until the pick was turned over', () => {
    const finds = D02_ROUNDS.flatMap((r, i) => (r.kind === 'find' ? [{ r, i }] : []));
    expect(finds).toHaveLength(4);
    for (const { r, i } of finds) {
      let s = reduceD02(createD02State(), { type: 'selectRound', index: i });
      // the ring already speaks the language of the question
      expect(s.view).toBe(r.encoding);
      expect(readable(s, r.encoding)).toBe(false);
      // nothing to turn over yet
      expect(reduceD02(s, { type: 'check' })).toBe(s);
      const right = patternOf(r.encoding, r.value), wrong = (right + 5) % 16;
      s = reduceD02(s, { type: 'pick', pattern: right });
      // even the right one gives nothing away by being picked
      expect(pickedValue(s)).toBeNull();
      expect(readable(s, r.encoding)).toBe(false);
      // a wrong pick shows its own value and leaves the ring covered
      s = fold(D02, s, [{ type: 'pick', pattern: wrong }, { type: 'check' }]);
      expect(pickedValue(s)).not.toBeNull();
      expect(pickedValue(s)).not.toBe(r.value);
      expect(readable(s, r.encoding)).toBe(false);
      expect(solvedFind(s, i)).toBe(false);
      // another pick is covered again
      s = reduceD02(s, { type: 'pick', pattern: right });
      expect(pickedValue(s)).toBeNull();
      s = reduceD02(s, { type: 'check' });
      expect(pickedValue(s)).toBe(r.value);
      expect(readable(s, r.encoding)).toBe(true);
      expect(solvedFind(s, i)).toBe(true);
      // the other open questions stay open, whichever encoding is put on the ring
      for (const other of finds) if (other.i !== i) {
        const t = reduceD02(s, { type: 'setView', encoding: other.r.encoding });
        expect(readable(t, t.view)).toBe(false);
        expect(pickedValue(t)).toBeNull();
      }
    }
  });
  it('grades the pick alone, saves no answers beyond it, and comes back covered', () => {
    const picked = reduceD02(createD02State(), { type: 'pick', pattern: patternOf('signMagnitude', -5) });
    const turned = reduceD02(picked, { type: 'check' });
    expect(gradeD02(picked)).toEqual(gradeD02(turned));
    expect(gradeD02(picked).checks[0].passed).toBe(true);
    expect(serializeD02(turned)).toEqual(serializeD02(picked));
    expect(Object.keys(serializeD02(turned) as object)).toEqual(['round', 'view', 'picks', 'overflow', 'walked']);
    const back = createD02State(JSON.parse(JSON.stringify(serializeD02(turned))));
    expect(back.picks[0]).toBe(0b1101);
    expect(readable(back, 'signMagnitude')).toBe(false);
  });
  it('turns all four over in the demonstration', () => {
    const start = createD02State();
    const end = fold(D02, start, D02.autoSolve(start).map((t) => t.action));
    for (const i of [0, 1, 2, 3]) expect(solvedFind(end, i)).toBe(true);
  });
  it('counts where each ring breaks', () => {
    // −0 stands next to 0, so only ones' complement runs on over the end of the ring
    expect(breaksOf('twosComplement')).toEqual([7]);
    expect(breaksOf('excess')).toEqual([15]);
    expect(breaksOf('onesComplement')).toEqual([7]);
    expect(breaksOf('signMagnitude')).toContain(7);
  });
  it('find rounds grade by decoding in that encoding, not by comparing bit strings', () => {
    let s = createD02State();
    // 1101 is −5 in sign–magnitude but −3 in two's complement.
    s = fold(D02, s, [{ type: 'pick', pattern: 0b1101 }, { type: 'selectRound', index: 2 }, { type: 'pick', pattern: 0b1101 }]);
    const g = gradeD02(s);
    expect(g.checks[0].passed).toBe(true);
    expect(g.checks[2].passed).toBe(false);
    expect(g.checks[2].detail).toContain('−3');
  });

  it('add rounds need both the landing tile and the overflow call', () => {
    const idx = D02_ROUNDS.findIndex((r) => r.kind === 'add' && r.a === 5 && r.b === 4);
    let s = reduceD02(createD02State(), { type: 'selectRound', index: idx });
    expect(s.view).toBe('twosComplement');
    expect(reduceD02(s, { type: 'setView', encoding: 'excess' })).toBe(s);
    s = reduceD02(s, { type: 'pick', pattern: 0b1001 });
    expect(gradeD02(s).checks[idx].detail).toContain('溢出');
    s = reduceD02(s, { type: 'setOverflow', value: false });
    expect(gradeD02(s).checks[idx].passed).toBe(false);
    s = reduceD02(s, { type: 'setOverflow', value: true });
    expect(gradeD02(s).checks[idx].passed).toBe(true);
    const walked = reduceD02(s, { type: 'walk' });
    expect(walked.walked[idx]).toBe(true);
    expect(walked.walkTick).toBe(s.walkTick + 1);
    // −2 + −6: carry out but no overflow (exam item 8).
    const j = D02_ROUNDS.findIndex((r) => r.kind === 'add' && r.a === -2);
    let t = fold(D02, createD02State(), [{ type: 'selectRound', index: j }, { type: 'pick', pattern: 0b1000 }, { type: 'setOverflow', value: false }]);
    expect(gradeD02(t).checks[j].passed).toBe(true);
    t = reduceD02(t, { type: 'setOverflow', value: true });
    expect(gradeD02(t).checks[j].passed).toBe(false);
  });
});

describe('D03 float ruler', () => {
  it('encode rounds want the normalized, truncated byte', () => {
    let s = reduceD03(createD03State(), { type: 'selectRound', index: 1 });
    // 2 3/4 (01101011) is just as close to 2 5/8 as 2 1/2, but truncation must chop.
    for (const bit of [6, 5, 3, 1, 0]) s = reduceD03(s, { type: 'toggle', bit });
    expect(gradeD03(s).checks[1].passed).toBe(false);
    expect(gradeD03(s).checks[1].detail).toContain('比目标还大');
    s = reduceD03(s, { type: 'toggle', bit: 0 });
    expect(s.patterns[1]).toBe(encodeFloat8(2.625).pattern);
    expect(gradeD03(s).checks[1].passed).toBe(true);
    // A non-normalized byte with the right value is rejected with a reason.
    let t = createD03State();
    for (const bit of [6, 5, 2, 1]) t = reduceD03(t, { type: 'toggle', bit }); // 0 110 0110 = 3/8·4 = 1.5
    expect(gradeD03(t).checks[0].passed).toBe(false);
  });

  it('decode picks must be representable and are graded by value; order round uses the engine sum', () => {
    let s = reduceD03(createD03State(), { type: 'selectRound', index: 2 });
    expect(reduceD03(s, { type: 'pickValue', pattern: 0b01000110 })).toBe(s); // not normalized
    s = reduceD03(s, { type: 'pickValue', pattern: encodeFloat8(-3 / 8).pattern });
    expect(gradeD03(s).checks[2].passed).toBe(true);
    s = reduceD03(s, { type: 'selectRound', index: 4 });
    expect(orderSum(s).stored).toBe(2.5);
    s = reduceD03(s, { type: 'swapOrder', index: 0 });
    expect(orderSum(s).stored).toBe(2.5);
    s = reduceD03(s, { type: 'swapOrder', index: 1 });
    expect(orderSum(s).stored).toBe(2.75);
    expect(gradeD03(s).checks[4].passed).toBe(true);
    expect(reduceD03(s, { type: 'swapOrder', index: 2 })).toBe(s);
  });
});

describe('D04 text and pixels', () => {
  it('grades ASCII, UTF-8 lengths, the pixel bytes and the bitmap size with the engine', () => {
    let s = createD04State();
    for (const bit of [6, 3, 1, 0]) s = reduceD04(s, { type: 'toggle', bit });
    let g = gradeD04(s);
    expect(g.checks[0].passed).toBe(true);
    s = reduceD04(s, { type: 'setUtf8', index: 2, bytes: 2 });
    g = gradeD04(s);
    expect(g.checks[3].passed).toBe(false);
    s = reduceD04(s, { type: 'setUtf8', index: 2, bytes: 3 });
    expect(gradeD04(s).checks[3].passed).toBe(true);
    expect(reduceD04(s, { type: 'setUtf8', index: 2, bytes: 5 })).toBe(s);
    s = reduceD04(s, { type: 'setChannel', channel: 0, value: 255 });
    s = reduceD04(s, { type: 'setChannel', channel: 1, value: 192 });
    expect(gradeD04(s).checks[5].passed).toBe(true);
    s = reduceD04(s, { type: 'setSize', text: '307200' });
    expect(gradeD04(s).checks[6].detail).toContain('像素个数');
    s = reduceD04(s, { type: 'setSize', text: '7372800' });
    expect(gradeD04(s).checks[6].detail).toContain('除以 8');
    s = reduceD04(s, { type: 'setSize', text: '921,600' });
    expect(gradeD04(s).checks[6].passed).toBe(true);
    expect(parseSize('9 2 1 6 0 0')).toBe(921600);
    expect(parseSize('abc')).toBeNull();
    expect(parseSize('')).toBeNull();
  });
});

describe('D05 Huffman forest', () => {
  it('two picks merge, re-picking deselects, undo and reset replay the history', () => {
    let s = createD05State();
    s = reduceD05(s, { type: 'pick', id: 3 });
    expect(s.selected).toBe(3);
    expect(reduceD05(s, { type: 'pick', id: 3 }).selected).toBeNull();
    s = reduceD05(s, { type: 'pick', id: 2 });
    expect(s.forests[0]).toHaveLength(3);
    expect(s.selected).toBeNull();
    // clicking a child picks its root
    const merged = s.forests[0].find((r) => r.kind === 'node')!;
    expect(reduceD05(s, { type: 'pick', id: 3 }).selected).toBe(merged.id);
    s = reduceD05(s, { type: 'undo' });
    expect(s.forests[0]).toHaveLength(4);
    expect(reduceD05(s, { type: 'undo' })).toBe(s);
    expect(reduceD05(s, { type: 'pick', id: 42 })).toBe(s);
  });

  it('a complete but non-optimal tree fails with the engine cost; the optimal one passes', () => {
    let s = createD05State();
    // A+B first, then C, then D: a valid tree but not the Huffman tree.
    for (const id of [0, 1]) s = reduceD05(s, { type: 'pick', id });
    for (const id of [2, 4]) s = reduceD05(s, { type: 'pick', id });
    for (const id of [3, 5]) s = reduceD05(s, { type: 'pick', id });
    expect(s.forests[0]).toHaveLength(1);
    const bad = gradeD05(s).checks[0];
    expect(bad.passed).toBe(false);
    expect(bad.detail).toContain('最优是 平均 1.70');
    s = reduceD05(s, { type: 'resetForest' });
    for (const [a, b] of [[3, 2], [4, 1], [5, 0]]) {
      s = reduceD05(s, { type: 'pick', id: a });
      s = reduceD05(s, { type: 'pick', id: b });
    }
    const good = gradeD05(s).checks[0];
    expect(good.passed).toBe(true);
    expect(good.detail).toContain('A=0 B=10 C=110 D=111');
  });

  it('RLE accepts any field width that reaches the minimum (k = 4 and k = 5 both give 30 bits)', () => {
    let s = reduceD05(createD05State(), { type: 'selectRound', index: RLE_ROUND });
    expect(reduceD05(s, { type: 'pick', id: 0 })).toBe(s);
    expect(reduceD05(s, { type: 'setRleBits', bits: 9 })).toBe(s);
    s = reduceD05(s, { type: 'setRleBits', bits: 3 });
    expect(gradeD05(s).checks[2].passed).toBe(false);
    expect(gradeD05(s).checks[2].detail).toContain('36');
    for (const bits of [4, 5]) expect(gradeD05(reduceD05(s, { type: 'setRleBits', bits })).checks[2].passed).toBe(true);
  });

  it('replayForest rejects histories that reuse a merged root', () => {
    expect(replayForest(D05_PUZZLES[0], [[0, 1], [0, 2]])).toBeNull();
    expect(createD05State({ round: 0, merges: [[[0, 1], [0, 2]], []], rleBits: null }).merges[0]).toEqual([]);
  });
});

describe('D06 storage tower', () => {
  it('swaps neighbours and grades the order with checkTower', () => {
    let s = createD06State();
    expect(gradeD06(s).checks[0].passed).toBe(false);
    expect(reduceD06(s, { type: 'swap', index: 4 })).toBe(s);
    s = reduceD06(s, { type: 'swap', index: 0 });
    expect(s.order.slice(0, 2)).toEqual(['register', 'ssd']);
    for (const i of [2, 1, 3, 2]) s = reduceD06(s, { type: 'swap', index: i });
    expect(s.order).toEqual(['register', 'cache', 'ram', 'ssd', 'hdd']);
    expect(gradeD06(s).checks[0].passed).toBe(true);
  });

  it('the hit rate must meet the budget and be the smallest whole percent that does', () => {
    expect(minimalHitRate()).toBe(95);
    let s = reduceD06(createD06State(), { type: 'setHitRate', value: 94 });
    expect(gradeD06(s).checks[1].passed).toBe(false);
    s = reduceD06(s, { type: 'setHitRate', value: 99 });
    expect(gradeD06(s).checks[1].detail).toContain('再往下找');
    s = reduceD06(s, { type: 'setHitRate', value: 95 });
    expect(gradeD06(s).checks[1].passed).toBe(true);
    expect(reduceD06(s, { type: 'setHitRate', value: 101 })).toBe(s);
    expect(reduceD06(s, { type: 'send' }).sent).toBe(s.sent + 1);
    expect(createD06State({ round: 1, order: ['ram', 'ram', 'ram', 'ram', 'ram'], hitRate: 3 }).hitRate).toBe(50);
  });
});

describe('S-BITS sandbox', () => {
  it('has no demo and grades anything as fine', async () => {
    expect(SBITS.autoSolve(SBITS.createInitialState())).toEqual([]);
    expect((await SBITS.grade(SBITS.createInitialState())).passed).toBe(true);
  });

  it('integer, float and text tools update through the reducer', () => {
    let s = createSBitsState();
    s = reduceSBits(s, { type: 'setIntBits', bits: 8 });
    expect(s.intBits).toBe(8);
    s = reduceSBits(s, { type: 'toggleInt', bit: 7 });
    expect(s.intPattern).toBe(0b10001011);
    expect(reduceSBits(s, { type: 'toggleInt', bit: 8 })).toBe(s);
    s = reduceSBits(s, { type: 'setIntBits', bits: 4 });
    expect(s.intPattern).toBe(0b1011);
    expect(reduceSBits(s, { type: 'setIntPattern', pattern: 16 })).toBe(s);
    s = reduceSBits(s, { type: 'setFloatInput', text: '2 5/8' });
    expect(s.floatPattern).toBe(0b01101010);
    s = reduceSBits(s, { type: 'setFloatInput', text: 'abc' });
    expect(s.floatInput).toBe('abc');
    expect(s.floatPattern).toBe(0b01101010);
    s = reduceSBits(s, { type: 'setText', text: '一二三四五六七八九十甲乙丙丁' });
    expect([...s.text]).toHaveLength(12);
    expect(parseNumber('−3/8')).toBe(-0.375);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('1/0')).toBeNull();
  });

  it('drafts round-trip and junk falls back', () => {
    const s = reduceSBits(reduceSBits(createSBitsState(), { type: 'setTab', tab: 'text' }), { type: 'setText', text: 'é' });
    expect(createSBitsState(JSON.parse(JSON.stringify(SBITS.serializeDraft!(s))))).toEqual({ ...s, tick: 0 });
    expect(createSBitsState({ tab: 'int', intBits: 4, intPattern: 99 })).toEqual(createSBitsState());
  });
});
