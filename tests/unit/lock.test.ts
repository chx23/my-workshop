import { afterEach, describe, expect, it } from 'vitest';
import lock from '../../src/apps/lock/index.tsx';
import { bitsOf, clashIn, faultOf, firstWrong, gcd, inverseOf, isGrowing, LECTURE_BAG, LECTURE_KEY, publicOf, sameBits, show, slipIn, sum, takeOff, turnBack, unlock, weigh, type LockKey } from '../../src/apps/lock/engine/knapsack.ts';
import { bitsOfByte, bitsOfText, groupsOf, readMessage, textOfBits } from '../../src/apps/lock/engine/message.ts';
import { LECTURE_SPEED, makeKey, MARKS, perSecond, rulerAt, sayTime, secondsFor, timeSearch, tryAll, YEAR } from '../../src/apps/lock/engine/search.ts';
import { deliver, judge, ORDERS, readByStrangers } from '../../src/apps/lock/engine/shop.ts';
import { ASKED, atDial, atRule, atScales, BACK, canReveal, enter, INSIDE, OUTSIDE, OVERHEARD, queue, reduce, restore, ROUND, RULE_LOAD, serialize, spans, unguessed, verdict, type LockAction, type LockState } from '../../src/apps/lock/model.ts';
import { DOOR, PLACES, SECONDS, view } from '../../src/apps/lock/scenes/layout.ts';
import { trace } from '../../src/apps/lock/trace.ts';
import { readJourney, useJourney, emptyJourney } from '../../src/platform/journey.ts';
import type { GradeResult } from '../../src/platform/contracts.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const run = (s: LockState, ...actions: LockAction[]) => actions.reduce(reduce, s);
const all = (n: number) => Array.from({ length: 2 ** n }, (_, v) => bitsOf(v, n));
const grade = (s: LockState, act: string) => verdict(s, act) as GradeResult | null;
afterEach(() => useJourney.setState({ journey: emptyJourney }));

describe('the numbers of the lecture', () => {
  it('page 53: ten public weights, one message, one total', () => {
    expect(LECTURE_BAG.weights).toEqual([191, 691, 573, 337, 365, 730, 651, 493, 177, 354]);
    expect(show(LECTURE_BAG.bits)).toBe('1001100001');
    expect(191 + 337 + 365 + 354).toBe(1247);
    expect(weigh(LECTURE_BAG.weights, LECTURE_BAG.bits)).toBe(1247);
    const { tries, hits } = tryAll(LECTURE_BAG.weights, 1247);
    expect(tries).toBe(2 ** 10);
    // the slide shows the first; the engine finds that 691 = 337 + 354 allows a second
    expect(hits.map((v) => show(bitsOf(v, 10)))).toEqual(['1001100001', '1100100000']);
  });
  it('page 55: private 2 5 8 17, m = 37, x = 25, y = 3, public 13 14 15 18', () => {
    expect(LECTURE_KEY).toEqual({ weights: [2, 5, 8, 17], modulus: 37, multiplier: 25 });
    expect(publicOf(LECTURE_KEY)).toEqual([13, 14, 15, 18]);
    expect(OUTSIDE).toEqual([13, 14, 15, 18]);
    expect([50, 125, 200, 425].map((v) => v % 37)).toEqual([13, 14, 15, 18]);
    expect(inverseOf(LECTURE_KEY)).toBe(3);
    expect((25 * 3) % 37).toBe(1);
    expect([BACK, ROUND]).toEqual([3, 37]);
    for (const [i, w] of OUTSIDE.entries()) expect((w * 3) % 37).toBe(INSIDE[i]);
  });
  it('page 46: 2 to the n steps at a million a second', () => {
    expect(secondsFor(10, LECTURE_SPEED)).toBeCloseTo(0.001, 4);
    expect(secondsFor(30, LECTURE_SPEED) / 60).toBeCloseTo(17.9, 1);
    expect(secondsFor(50, LECTURE_SPEED) / YEAR).toBeCloseTo(35.7, 1);
    expect(secondsFor(60, LECTURE_SPEED) / YEAR / 100).toBeCloseTo(366, -0.5);
  });
  it('the sample byte goes through the door as 46 and 27', () => {
    const [a, b] = groupsOf(bitsOfByte(0b10111100));
    expect([weigh(OUTSIDE, a), weigh(OUTSIDE, b)]).toEqual([46, 27]);
    expect([turnBack(LECTURE_KEY, 46), turnBack(LECTURE_KEY, 27)]).toEqual([27, 7]);
    expect(unlock(LECTURE_KEY, 46)).toEqual({ bits: [1, 0, 1, 1], left: 0 });
    expect(unlock(LECTURE_KEY, 27)).toEqual({ bits: [1, 1, 0, 0], left: 0 });
  });
});

describe('locks', () => {
  it('give back every message there is, for keys of every size', () => {
    for (let n = 1; n <= 10; n += 1) for (let seed = 1; seed <= (n < 8 ? 40 : 8); seed += 1) {
      const key = makeKey(n, seed * 7919 + n), outside = publicOf(key);
      expect(isGrowing(key.weights)).toBe(true);
      expect(key.modulus).toBeGreaterThan(sum(key.weights));
      expect(gcd(key.multiplier, key.modulus)).toBe(1);
      const wrong = all(n).filter((m) => {
        const back = unlock(key, weigh(outside, m));
        return !back || back.left !== 0 || !sameBits(back.bits, m);
      });
      expect(wrong, JSON.stringify(key)).toEqual([]);
      expect(firstWrong(key)).toBeNull();
    }
  });
  it('know a growing row from one that is not', () => {
    expect(isGrowing([2, 5, 8, 17])).toBe(true);
    expect(isGrowing([1, 2, 4, 8, 16])).toBe(true);
    expect(isGrowing([13, 14, 15, 18])).toBe(false);
    expect(slipIn([13, 14, 15, 18])).toBe(2);
    // as heavy as all before it is not heavier
    expect(slipIn([1, 2, 3])).toBe(2);
    expect(slipIn([5, 2, 9])).toBe(1);
    expect(slipIn([0, 1])).toBe(0);
  });
  it('are read by the rule exactly when the row grows', () => {
    for (const m of all(4)) expect(takeOff(INSIDE, weigh(INSIDE, m)).bits).toEqual(m);
    const read = all(4).filter((m) => sameBits(takeOff(OUTSIDE, weigh(OUTSIDE, m)).bits, m)).length;
    expect(readByStrangers(LECTURE_KEY)).toBe(read);
    expect(read).toBe(11);
    expect(takeOff(OUTSIDE, 27)).toEqual({ bits: [0, 0, 0, 1], left: 9 });
  });
  it('always fail in a way that can be shown when multiplier and modulus share a factor', () => {
    const kinds = new Set<string>();
    const check = (key: LockKey) => {
      const g = gcd(key.multiplier, key.modulus), fault = faultOf(key);
      if (g === 1) return expect(fault, JSON.stringify(key)).toBeNull();
      expect(inverseOf(key)).toBeNull();
      expect(fault, JSON.stringify(key)).not.toBeNull();
      kinds.add(fault!.kind);
      expect(key.modulus % fault!.factor + (key.multiplier % fault!.factor)).toBe(0);
      const outside = publicOf(key);
      if (fault!.kind === 'clash') {
        expect(sameBits(fault!.a, fault!.b)).toBe(false);
        expect([weigh(outside, fault!.a), weigh(outside, fault!.b)]).toEqual([fault!.total, fault!.total]);
      } else if (fault!.kind === 'unreachable') {
        // nothing the dial could be turned by ever stops at that weight
        const stops = Array.from({ length: key.modulus }, (_, y) => (outside[fault!.index] * y) % key.modulus);
        expect(stops.includes(key.weights[fault!.index]), JSON.stringify(key)).toBe(false);
      } else expect((fault!.marks[1] * key.multiplier) % key.modulus).toBe((fault!.marks[0] * key.multiplier) % key.modulus);
    };
    for (let modulus = 33; modulus <= 49; modulus += 1) for (let multiplier = 2; multiplier < 33; multiplier += 1) check({ weights: INSIDE, modulus, multiplier });
    for (let seed = 1; seed < 200; seed += 1) {
      const key = makeKey(3 + (seed % 6), seed);
      for (const f of [2, 3, 5]) check({ ...key, modulus: key.modulus * f, multiplier: f * (1 + (seed % 7)) });
    }
    check({ weights: [2, 6], modulus: 10, multiplier: 2 });
    expect([...kinds].sort()).toEqual(['clash', 'marks', 'unreachable']);
    // the one the second act suggests
    expect(faultOf({ ...LECTURE_KEY, modulus: 35 })).toEqual({ kind: 'clash', factor: 5, a: [0, 0, 1, 0], b: [0, 1, 0, 1], total: 25 });
    expect(clashIn(OUTSIDE)).toBeNull();
  });
});

describe('the eavesdropper', () => {
  it('tries every message once and finds what a plain loop finds', () => {
    for (let n = 1; n <= 12; n += 1) {
      const outside = publicOf(makeKey(n, 31 * n)), goal = weigh(outside, bitsOf(Math.floor(2 ** n * 0.6), n));
      const { tries, hits } = tryAll(outside, goal);
      expect(tries).toBe(2 ** n);
      expect(hits).toEqual(all(n).flatMap((m, v) => (weigh(outside, m) === goal ? [v] : [])));
    }
    expect(tryAll(OUTSIDE, 46)).toEqual({ tries: 16, hits: [0b1011] });
    expect(tryAll(OUTSIDE, 1).hits).toEqual([]);
    expect(() => tryAll(Array(27).fill(1), 1)).toThrow();
  });
  it('is timed on a real search, and the rest is worked out from that speed', () => {
    let now = 0;
    const pace = timeSearch(ASKED[0], () => (now += 50));
    expect(pace).toMatchObject({ n: 20, tries: 1_048_576, ms: 50 });
    expect(pace.found).toBeGreaterThanOrEqual(1);
    const [a, b, c] = spans(pace);
    expect([a.measured, b.measured, c.measured]).toEqual([true, false, false]);
    expect(a.seconds).toBeCloseTo(0.05, 9);
    // twenty more weights are 2^20 times as many ways
    expect(b.seconds / a.seconds).toBeCloseTo(2 ** 20, 0);
    expect(c.seconds / b.seconds / 2 ** 60).toBeCloseTo(1, 9);
    expect(perSecond(pace)).toBeCloseTo(1_048_576 / 0.05, 3);
    expect(timeSearch(12, () => performance.now()).ms).toBeGreaterThan(0);
  });
  it('puts a span of time where it belongs on the ruler and says it in plain words', () => {
    MARKS.forEach((m, i) => expect(rulerAt(m)).toBeCloseTo(i, 9));
    expect(rulerAt(0.001)).toBe(0);
    expect(rulerAt(1e60)).toBe(MARKS.length - 1);
    expect(rulerAt(600)).toBeGreaterThan(1);
    expect(rulerAt(600)).toBeLessThan(2);
    expect(sayTime(0.0123)).toBe('0.012 秒');
    expect(sayTime(90)).toBe('1.5 分钟');
    expect(sayTime(7200)).toBe('2 小时');
    expect(sayTime(50 * YEAR)).toBe('50 年');
    expect(sayTime(3e14 * YEAR)).toBe('300 万亿年');
  });
});

describe('messages', () => {
  it('are letters or bits, four to a group', () => {
    expect(readMessage('10111100')).toEqual({ text: null, bits: [1, 0, 1, 1, 1, 1, 0, 0] });
    expect(readMessage('10110')?.bits).toEqual([1, 0, 1, 1, 0, 0, 0, 0]);
    expect(readMessage('Hi')).toEqual({ text: 'Hi', bits: [...bitsOfByte(72), ...bitsOfByte(105)] });
    expect(readMessage('101')?.text).toBe('101');
    expect(readMessage('四个汉字')).toBeNull();
    expect(readMessage('')).toBeNull();
    expect(readMessage('ABCDE')?.text).toBe('ABC');
    expect(textOfBits(bitsOfText('ROSE'))).toBe('ROSE');
    expect(textOfBits(bitsOfByte(7))).toBe('□');
  });
});

describe('the shop', () => {
  const key = (weights: number[], modulus: number, multiplier: number): LockKey => ({ weights, modulus, multiplier });
  const failed = (k: LockKey) => judge(k).filter((c) => !c.passed).map((c) => c.id);
  it('accepts a sound key and gives every order back', () => {
    for (const k of [LECTURE_KEY, key([2, 5, 9, 20], 41, 11), key([1, 2, 4, 8], 17, 5)]) {
      expect(failed(k), JSON.stringify(k)).toEqual([]);
      for (const o of ORDERS) expect(deliver(k, o).read).toBe(o);
    }
  });
  it('names what is wrong and shows a message that proves it', () => {
    // not growing: 1110 weighs as much as 0001
    const flat = judge(key([1, 2, 3, 6], 13, 5)).find((c) => c.id === 'growing')!;
    expect(flat.detail).toContain('第 3 个是 3，前面加起来已经有 3');
    expect(flat.detail).toContain('消息 1100 会被读成 0010');
    // the dial is too small for all four together
    expect(failed(key([2, 5, 8, 17], 31, 7))).toContain('room');
    expect(judge(key([2, 5, 8, 17], 31, 7)).find((c) => c.id === 'room')!.detail).toContain('停在 1');
    // a common factor
    const shared = judge(key([2, 5, 8, 17], 35, 25)).find((c) => c.id === 'coprime')!;
    expect(shared.passed).toBe(false);
    expect(shared.detail).toContain('0010 和 0101 都重 25');
    // multiplied, but every stranger can still see which is heavy
    expect(failed(key([1, 2, 4, 8], 99, 5))).toEqual(['hidden']);
    expect(readByStrangers(key([1, 2, 4, 8], 99, 5))).toBe(16);
    // the first key of the act fails in more than one place, and at least one order comes back wrong
    expect(failed(restore().choice)).toEqual(expect.arrayContaining(['growing', 'room', 'coprime', 'orders']));
  });
  it('never passes a key that loses a message, and never blames one that loses none', () => {
    for (let seed = 1; seed < 400; seed += 1) {
      const base = makeKey(4, seed), k = seed % 3 ? base : { ...base, modulus: Math.max(2, base.modulus - (seed % 11)), multiplier: 2 + (seed % 9) };
      const lost = inverseOf(k) === null || firstWrong(k) !== null, bad = failed(k).filter((id) => id !== 'hidden');
      if (lost) expect(bad.length, JSON.stringify(k)).toBeGreaterThan(0);
      else expect(bad.filter((id) => id === 'coprime' || id === 'orders'), JSON.stringify(k)).toEqual([]);
    }
  });
});

describe('the first act', () => {
  it('locks outside with public weights only and opens inside with the dial', () => {
    let s = restore();
    expect(s.byte).toEqual({ pattern: 0b10111100, own: false });
    // nobody walks in before everything is posted
    expect(run(s, { type: 'go', side: 'in' }).side).toBe('out');
    s = run(s, { type: 'load', index: 0 }, { type: 'post' });
    expect([s.refused, s.sent]).toEqual([2, []]);
    s = run(s, { type: 'load', index: 2 }, { type: 'load', index: 3 }, { type: 'post' });
    expect(s.sent).toEqual([46]);
    s = run(s, { type: 'load', index: 0 }, { type: 'load', index: 1 }, { type: 'post' });
    expect(s.sent).toEqual([46, 27]);
    expect(atScales(s)).toBeNull();
    s = run(s, { type: 'go', side: 'in' });
    // the weights stay on the rail until the dial has come to rest
    expect(run(s, { type: 'turn', by: 45 }, { type: 'try', index: 3 }).tried).toEqual([null, null, null, null]);
    s = run(s, { type: 'turn', by: 99 });
    expect(atDial(s)).toMatchObject({ total: 46, load: 27, landed: true, next: 3 });
    // only the heaviest that is left may be tried
    expect(run(s, { type: 'try', index: 0 })).toEqual(s);
    s = run(s, { type: 'try', index: 3 }, { type: 'try', index: 2 }, { type: 'try', index: 1 });
    expect(s.tried).toEqual([null, 0, 1, 1]);
    expect(verdict(s, 'play')).toBeNull();
    s = run(s, { type: 'try', index: 0 }, { type: 'tick' }, { type: 'turn', by: 27 });
    expect(atDial(s)!.load).toBe(7);
    // 17 and 8 are too heavy, 5 fits and 2 empties the pan
    s = run(s, { type: 'try', index: 3 }, { type: 'try', index: 2 }, { type: 'try', index: 1 }, { type: 'try', index: 0 }, { type: 'tick' });
    expect(s.opened).toEqual([[1, 0, 1, 1], [1, 1, 0, 0]]);
    expect(grade(s, 'play')!.passed).toBe(true);
  });
  it('works for any message, empty groups included', () => {
    for (const text of ['Hi!', '00000000', '11110000', '000011110101', 'A']) {
      let s = run(restore(), { type: 'write', text });
      while (atScales(s)) s = run(s, ...atScales(s)!.flatMap((b, index): LockAction[] => (b ? [{ type: 'load', index }] : [])), { type: 'post' });
      s = run(s, { type: 'go', side: 'in' });
      for (let guard = 0; atDial(s) && guard < 60; guard += 1) {
        const at = atDial(s)!;
        s = run(s, at.done ? { type: 'tick' } : at.landed ? { type: 'try', index: at.next! } : { type: 'turn', by: at.total });
      }
      expect(grade(s, 'play'), text).toMatchObject({ passed: true });
      expect(s.opened.flat()).toEqual(s.bits);
    }
  });
  it('starts from the byte of the first lesson when there is one', () => {
    const at = '2026-12-22T00:00:00.000Z';
    useJourney.setState({ journey: readJourney({ version: 1, relics: { D01: { kind: 'byte', data: { pattern: 0b01000001 }, caption: '01000001', at } } }) });
    expect(restore().byte).toEqual({ pattern: 65, own: true });
    expect(show(restore().bits)).toBe('01000001');
    useJourney.setState({ journey: readJourney({ version: 1, relics: { D01: { kind: 'byte', data: { pattern: 999 }, caption: 'x', at } } }) });
    expect(restore().byte).toEqual({ pattern: 0b10111100, own: false });
  });
});

describe('the second act', () => {
  const three: LockAction[] = [{ type: 'guess', n: 20, mark: 0 }, { type: 'guess', n: 40, mark: 3 }, { type: 'guess', n: 100, mark: 6 }];
  it('shows no answer before all three spans have been guessed', () => {
    let s = run(restore(), { type: 'spin', bag: 4 }, { type: 'tick' });
    expect(s.guess).toEqual({ 20: null, 40: null, 100: null });
    // in any order, and a guess of the very first mark is a guess
    for (const [i, a] of [three[2], three[0], three[1]].entries()) {
      expect(unguessed(s)).toHaveLength(3 - i);
      expect([canReveal(s), run(s, { type: 'reveal' }).timing]).toEqual([false, false]);
      s = run(s, a);
    }
    expect(s.guess).toEqual({ 20: 0, 40: 3, 100: 6 });
    expect([canReveal(s), run(s, { type: 'reveal' }).timing]).toEqual([true, true]);
    // a slide pushed below its first mark stays there, it does not go back to unset
    expect(run(s, { type: 'guess', n: 20, mark: -1 }).guess[20]).toBe(0);
    // guesses alone do not open it either: something has to have been tried
    expect(canReveal(run(restore(), ...three))).toBe(false);
  });
  it('asks for the small bags before the large ones can be revealed', () => {
    let s = run(restore(), { type: 'reveal' });
    expect(s.timing).toBe(false);
    s = run(s, { type: 'spin', bag: 4 }, { type: 'tick' }, ...three, { type: 'reveal' });
    expect(s.timing).toBe(true);
    // the guess is closed from here on
    expect(run(s, { type: 'guess', n: 100, mark: 1 }).guess[100]).toBe(6);
    s = run(s, { type: 'timed', pace: { n: 20, tries: 2 ** 20, ms: 9, found: 1 } });
    expect([s.shown.guess, s.timing]).toEqual([true, false]);
    expect(OVERHEARD[10].goal).toBe(1247);
  });
  it('lets the rule work on private weights, asks, and then lets it fail on the public ones', () => {
    const solve = (s: LockState) => {
      while (!atRule(s).done) s = run(s, { type: 'rule', index: atRule(s).next! });
      return s;
    };
    let s = run(restore(), { type: 'probe', probe: 'rule' });
    expect(run(s, { type: 'bet', answer: 'no' }).bet).toBeNull();
    s = solve(s);
    expect([atRule(s).left, s.ruleTried]).toEqual([0, [1, 1, 0, 1]]);
    s = run(s, { type: 'bet', answer: 'yes' });
    expect([s.rack, s.shown.rule]).toEqual(['public', false]);
    s = solve(s);
    expect([atRule(s).left, s.shown.rule]).toEqual([9, true]);
    // and yet there is an answer
    expect(tryAll(OUTSIDE, RULE_LOAD.public).hits).toEqual([0b1100]);
  });
  it('counts the broken lock only once it is mended', () => {
    let s = run(restore(), { type: 'bench', which: 'multiplier', value: 24 });
    expect([s.broke, s.shown.factor]).toEqual([false, false]);
    s = run(s, { type: 'bench', which: 'modulus', value: 36 });
    expect([s.broke, s.shown.factor]).toEqual([true, false]);
    s = run(s, { type: 'bench', which: 'modulus', value: 37 });
    expect(s.shown.factor).toBe(true);
  });
});

describe('demonstrations, drafts and the way out', () => {
  it.each(['play', 'inspect', 'build'])('%s is finished by its own demonstration', (act) => {
    let s = enter(restore(), act);
    const steps = lock.autoSolve(s, act);
    for (const [i, { action, delayMs }] of steps.entries()) {
      // never ahead of what the scene still shows
      if ((action as LockAction).type === 'tick') expect(delayMs).toBeGreaterThanOrEqual((s.spinning ? SECONDS.spin[s.spinning] : SECONDS.solved) * 1000);
      s = reduce(s, action as LockAction);
      if (act !== 'build' && i < steps.length - 1) expect(verdict(s, act), `step ${i}`).toBeNull();
    }
    expect(grade(s, act)!.passed).toBe(true);
    expect(s.closing).toBe(0);
  });
  it('shows the last scene only for a sound key', () => {
    expect(run(restore(), { type: 'close' }).closing).toBe(0);
    const done = lock.autoSolve(restore(), 'build').reduce((s, { action }) => reduce(s, action as LockAction), restore());
    const s = run(done, { type: 'close' });
    expect(s.closing).toBe(1);
    // eight bits in, eight bits out, with the player's own key
    const eight = bitsOfByte(s.byte.pattern);
    expect(groupsOf(eight).flatMap((g) => unlock(s.choice, weigh(publicOf(s.choice), g))!.bits)).toEqual(eight);
    expect(enter(s, 'build').closing).toBe(0);
    expect(run(s, { type: 'weight', index: 0, value: 3 }).closing).toBe(0);
  });
  it('drafts come back as they were and survive damage', () => {
    const s = run(restore(), { type: 'write', text: 'Hi' }, { type: 'load', index: 1 }, { type: 'post' }, { type: 'guess', n: 40, mark: 3 }, { type: 'bench', which: 'modulus', value: 40 }, { type: 'weight', index: 2, value: 9 }, { type: 'wheel', which: 'modulus', value: 41 });
    const back = restore(JSON.parse(JSON.stringify(serialize(s))));
    for (const k of ['text', 'bits', 'sent', 'side', 'guess', 'bench', 'broke', 'shown', 'choice'] as const) expect(back[k], k).toEqual(s[k]);
    expect(JSON.stringify(serialize(s)).length).toBeLessThan(2000);
    // a first mark that was chosen comes back as chosen
    expect(restore(JSON.parse(JSON.stringify(serialize(run(s, { type: 'guess', n: 20, mark: 0 }))))).guess).toEqual({ 20: 0, 40: 3, 100: null });
    // drafts from before the guess was asked for: 0 was where every slide began, whatever stands elsewhere was moved
    const old = { v: 1, message: '10111100', kept: true, sent: [], opened: 0, guess: { 20: 0, 40: 4, 100: 0 }, pace: null, shown: { guess: false, rule: false, factor: false } };
    expect(restore(old).guess).toEqual({ 20: null, 40: 4, 100: null });
    const seen = restore({ ...old, pace: { n: 20, tries: 2 ** 20, ms: 9, found: 1 }, shown: { guess: true, rule: false, factor: false } });
    expect([seen.shown.guess, seen.pace?.ms, seen.guess[40]]).toEqual([true, 9, 4]);
    for (const bad of [null, 7, 'x', [], {}, { v: 2 }, { v: 1 }, { v: 1, message: '四', sent: 'x', opened: 9 }, { v: 1, message: '1011', kept: false, sent: [999], opened: 3 }, { v: 1, pace: { n: 20, tries: 3, ms: -1 }, shown: { guess: true, rule: true } }, { v: 1, choice: { weights: [1, 'a', 900, null], modulus: 0 }, bench: { modulus: 5000 } }]) {
      const r = restore(bad);
      expect(r.bits.length % 4).toBe(0);
      expect(r.sent.every((t, i) => t === weigh(OUTSIDE, queue(r)[i]))).toBe(true);
      expect([r.shown.guess, r.shown.rule]).toEqual([false, false]);
      expect(r.choice.weights.every((w) => w >= 1 && w <= 40)).toBe(true);
      expect(() => (lock.view(r, 'play'), judge(r.choice), trace(r))).not.toThrow();
    }
  });
  it('one turn of the dial runs on the processor and ends in the adder', async () => {
    const adder = await loadAdder();
    for (const text of ['', 'Hi', '00000000', '1111', '00010001']) {
      const s = text ? run(restore(), { type: 'write', text }) : restore();
      const t = trace(s)!, value = (name: string) => t.terms.find((x) => x.name === name)!.value;
      const load = value('投进来的数') * BACK + ROUND * value('去掉几圈');
      expect(load).toBe(turnBack(LECTURE_KEY, value('投进来的数')));
      expect(t.steps.at(-1)!.regs[7]).toBe(load);
      expect(t.add.sum).toBe(load);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
      const n = queue(s).length;
      expect(t.note).toContain(`这样算 ${n} 次`);
      expect(t.note).toContain(`${n} × 16 = ${n * 16}`);
    }
  });
  it('looks at one addition of the act and the place the player is in', async () => {
    const adder = await loadAdder();
    const look = (s: LockState) => {
      const t = trace(s)!, [a, b, c, d] = t.terms.map((x) => x.value);
      expect([t.add.sum, t.steps.at(-1)!.regs[7]]).toEqual([a * b + c * d, a * b + c * d]);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
      expect(t.lead).toContain(String(t.add.sum));
      return { ...t, sum: t.add.sum };
    };
    const seen = lock.autoSolve(restore(), 'inspect').reduce((s, { action }) => reduce(s, action as LockAction), enter(restore(), 'inspect'));
    // what was overheard, for either bag
    expect(look(run(enter(restore(), 'inspect'), { type: 'spin', bag: 4 }, { type: 'tick' }))).toMatchObject({ sum: 46 });
    const ten = look(run(enter(restore(), 'inspect'), { type: 'spin', bag: 10 }, { type: 'tick' }));
    expect([ten.sum, ten.lead.includes('1001100001')]).toEqual([1247, true]);
    // the first step of the rule: private weights, then the public ones that get stuck
    const inside = run(enter(restore(), 'inspect'), { type: 'probe', probe: 'rule' });
    expect(look(inside)).toMatchObject({ sum: 24 - 17 });
    expect(look({ ...inside, rack: 'public', bet: 'no' })).toMatchObject({ sum: atRule({ ...inside, rack: 'public', ruleTried: [0, 0, 0, 1] }).left });
    // the bench: the public weight that hangs outside, broken or whole
    expect(look(seen)).toMatchObject({ sum: OUTSIDE[3] });
    expect(look(run(seen, { type: 'bench', which: 'modulus', value: 35 }))).toMatchObject({ sum: publicOf({ ...LECTURE_KEY, modulus: 35 })[3] });
    // the third act: the player's own key
    const made = lock.autoSolve(restore(), 'build').reduce((s, { action }) => reduce(s, action as LockAction), enter(restore(), 'build'));
    expect(look(made).sum).toBe(publicOf(made.choice)[made.choice.weights.indexOf(Math.max(...made.choice.weights))]);
  });
  it('walks through the open door: the camera’s way in passes the round hole', () => {
    const out = restore(), inside = run(out, ...(lock.autoSolve(out, 'play').map((x) => x.action) as LockAction[]).slice(0, 9));
    expect(inside.side).toBe('in');
    const a = view(out, 'play').camera.position, b = view(inside, 'play').camera.position;
    const t = (a[2] - DOOR.at[2]) / (a[2] - b[2]);
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThan(1);
    const off = Math.hypot(a[0] + (b[0] - a[0]) * t - DOOR.at[0], a[1] + (b[1] - a[1]) * t - DOOR.at[1]);
    expect(off).toBeLessThan(2.12 * DOOR.scale - 0.5);
    expect(PLACES.vault[2]).toBeLessThan(DOOR.at[2]);
  });
});
