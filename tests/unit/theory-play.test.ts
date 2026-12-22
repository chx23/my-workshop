import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fits } from '../../src/platform/relics.ts';
import { BB_COPY, BB_MULTIPLY, parseBareBones, runBareBones } from '../../src/worlds/theory/engine/barebones.ts';
import { DECIDERS } from '../../src/worlds/theory/engine/halting.ts';
import { COURSE_KEYS, encrypt, makeKeys, modPow, triesToOpen } from '../../src/worlds/theory/engine/rsa.ts';
import { citiesWithin, countTours, enumerateTours, log10Big, pileEdgeLog } from '../../src/worlds/theory/engine/tsp.ts';
import { tapeFromString } from '../../src/worlds/theory/engine/turing.ts';
import { insertAfter, linesOf, partner, printLines, removeLine } from '../../src/worlds/theory/levels/bbEdit.ts';
import { PAD, cellsTo, lockByte, openByte } from '../../src/worlds/theory/levels/byteLock.ts';
import { lockRelic, tapeOf, tapeRelic } from '../../src/worlds/theory/levels/relics.ts';
import { bigText, durationOfLog, durationText, raised, takes } from '../../src/worlds/theory/levels/scale.ts';
import { GUESS_CELLS, TRACE_TAPES, autoSolveT01, confirmed, createT01State, reduceT01, traceRun, type T01Action, type T01State } from '../../src/worlds/theory/levels/T01.runtime.ts';
import { TUBE_MAX, createT02State, parseCached, reduceT02, type T02Action } from '../../src/worlds/theory/levels/T02.runtime.ts';
import { createT03State, diagonalFor, reduceT03, standoff, verdictOf } from '../../src/worlds/theory/levels/T03.runtime.ts';
import { N_MAX, SPEEDS, TSP_ROUNDS, bruteSeconds, citiesInTime, createT04State, gradeT04, reduceT04, routeKey, serializeT04, solutionOf } from '../../src/worlds/theory/levels/T04.runtime.ts';
import { E_CHOICES, MESSAGE, MOD, REPLY, TRY_GUESSES, autoSolveT05, codes, createT05State, guessFor, keyTeeth, lastTry, nextTooth, reduceT05, serializeT05, thiefNeeds, trueD, type T05Action, type T05State } from '../../src/worlds/theory/levels/T05.runtime.ts';
import { ballHeight } from '../../src/worlds/theory/scenes/attic/Counters.tsx';
import { STATIONS as ATTIC } from '../../src/worlds/theory/scenes/attic/layout.ts';
import { shortWay } from '../../src/worlds/theory/scenes/kit.tsx';
import { ribbon } from '../../src/worlds/theory/scenes/paper.ts';
import { BOXES } from '../../src/worlds/theory/scenes/vault/Room.tsx';
import { OUTGROWN } from '../../src/worlds/theory/scenes/vault/RouteBench.tsx';
import { DOOR, STATIONS } from '../../src/worlds/theory/scenes/vault/layout.ts';

const play = <S, A>(reduce: (s: S, a: A) => S, s: S, ...actions: readonly A[]) => actions.reduce(reduce, s);
const solved = (): T05State => autoSolveT05(createT05State()).reduce((s, a) => reduceT05(s, a.action), createT05State());

describe('what the two chapters hand on', () => {
  it('the attic gives the tape of the player’s machine, or the book’s when theirs does not work yet', () => {
    const fresh = tapeRelic([createT01State()])!;
    expect(fits('T01', fresh.kind, fresh.data)).toBe(true);
    expect(fresh.data).toEqual({ cells: '*110*', head: 4 });
    const own = autoSolveT01(createT01State()).reduce<T01State>((s, a) => reduceT01(s, a.action), createT01State());
    const relic = tapeRelic([own])!;
    expect(fits('T01', relic.kind, relic.data)).toBe(true);
    expect(relic.caption).toContain('你写的机器');
    expect(tapeRelic([undefined])).toBeNull();
  });

  it('a tape is cut to what is written on it, but never loses its head', () => {
    const run = traceRun(0);
    const at = (text: string, head: number) => ({ ...run, final: { ...run.final, tape: tapeFromString(text), head } });
    expect(tapeOf(at('__1_1__', 2))).toEqual({ cells: '1_1', head: 0 });
    expect(tapeOf(at('1', -2))).toEqual({ cells: '__1', head: 0 });
    expect(tapeOf(at('1', 3))).toEqual({ cells: '1___', head: 3 });
  });

  it('the vault gives the player’s own public key and H locked with it', () => {
    for (const [s, e] of [
      [createT05State(), 5],
      [play<T05State, T05Action>(reduceT05, createT05State(), { type: 'field', field: 'n', text: '95' }, { type: 'pickE', e: 11 }), 11],
    ] as const) {
      const relic = lockRelic([undefined, s])!;
      expect(fits('T04', relic.kind, relic.data)).toBe(true);
      expect(relic.data).toEqual({ n: 95, e, message: 72, locked: Number(modPow(72n, BigInt(e), 95n)) });
    }
    expect(lockRelic([undefined, undefined])).toBeNull();
  });
});

describe('T01 at the bench', () => {
  it('tiles and the typed prediction are one thing', () => {
    let s = createT01State();
    expect(s.guess[0]).toHaveLength(GUESS_CELLS);
    s = reduceT01(s, { type: 'guess', cell: 5, symbol: '0' });
    s = reduceT01(s, { type: 'guess', cell: 4, symbol: '1' });
    expect(s.predictions[0]).toBe('*110*');
    s = reduceT01(s, { type: 'guess', cell: 4, symbol: '_' });
    expect(s.predictions[0]).toBe('');
    s = reduceT01(s, { type: 'predict', index: 0, text: '*110*' });
    expect(s.guess[0].join('')).toBe('__*110*');
    expect(reduceT01(s, { type: 'guess', cell: GUESS_CELLS })).toBe(s);
  });

  it('only the card the machine really uses moves it on', () => {
    const s = createT01State();
    const right = traceRun(0).frames[0].rule!;
    const wrong = reduceT01(s, { type: 'fire', rule: right + 1 });
    expect(wrong.trace.step).toBe(0);
    expect(wrong.fumble?.rule).toBe(right + 1);
    expect(reduceT01(s, { type: 'fire', rule: right }).trace.step).toBe(1);
    expect(TRACE_TAPES).toHaveLength(2);
  });
});

describe('T01 lamps', () => {
  it('no lamp gives a prediction away before the machine has run to the end', () => {
    let s = reduceT01(createT01State(), { type: 'predict', index: 0, text: '*110*' });
    expect(confirmed(s, 0)).toBe(false);
    s = reduceT01(s, { type: 'toEnd' });
    expect([confirmed(s, 0), confirmed(s, 1)]).toEqual([true, false]);
    s = reduceT01(s, { type: 'reset' });
    expect(confirmed(s, 0)).toBe(true);
    expect(confirmed(reduceT01(s, { type: 'predict', index: 0, text: '*111*' }), 0)).toBe(false);
  });
});

describe('T02 plate by plate', () => {
  it('editing plates prints the same program text that can be typed', () => {
    const act = (...a: T02Action[]) => play<ReturnType<typeof createT02State>, T02Action>(reduceT02, reduceT02(createT02State(), { type: 'edit', task: 0, source: '' }), ...a);
    let s = act({ type: 'letter', name: 'Y' }, { type: 'insert', kind: 'clear' }, { type: 'letter', name: 'X' }, { type: 'insert', kind: 'while' });
    expect(s.sources[0]).toBe('clear Y;\nwhile X not 0 do;\nend;\n');
    s = play(reduceT02, s, { type: 'cursor', at: 1 } as T02Action, { type: 'insert', kind: 'decr' } as T02Action);
    expect(s.sources[0]).toContain('  decr X;');
    expect(parseCached(s.sources[0]).ok).toBe(true);
    // taking the loop away keeps what was in it
    s = play(reduceT02, s, { type: 'cursor', at: 1 } as T02Action, { type: 'remove' } as T02Action);
    expect(s.sources[0]).toBe('clear Y;\ndecr X;\n');
  });

  it('survives a round trip through its plates without changing what it computes', () => {
    for (const source of [BB_COPY, BB_MULTIPLY]) {
      const p = parseBareBones(source);
      if (!p.ok) throw new Error('course program does not parse');
      const again = printLines('', linesOf(p.program.ops));
      const q = parseBareBones(again);
      if (!q.ok) throw new Error('printed program does not parse');
      const init = { X: 3n, Y: 2n };
      expect(runBareBones(q.program, init).vars).toEqual(runBareBones(p.program, init).vars);
    }
  });

  it('both ends of a loop find each other through a nested one', () => {
    let lines = insertAfter([], -1, 'while', 'X');
    lines = insertAfter(lines, 0, 'while', 'Y');
    expect([0, 1, 2, 3].map((i) => partner(lines, i))).toEqual([3, 2, 1, 0]);
    expect(removeLine(lines, 2).map((l) => l.kind)).toEqual(['while', 'end']);
  });

  it('a ball lies on the ones below it; only the top one falls', () => {
    expect(ballHeight(0, 3, 0, 1)).toBe(0);
    expect(ballHeight(2, 3, 0, 0)).toBe(2);
    expect(ballHeight(2, 3, 0, 1)).toBeCloseTo(TUBE_MAX + 1.6);
  });
});

describe('T03 at the judge', () => {
  it('whatever the judge answers, now or after taking it back, the wheel does the other thing', () => {
    DECIDERS.forEach((d, index) => {
      let s = reduceT03(createT03State(), { type: 'pick', index });
      if (s.decider !== index) s = { ...s, decider: index };
      const diag = diagonalFor(d);
      s = play(reduceT03, s, { type: 'build' }, { type: 'says', value: diag.says ? 1 : 0 }, { type: 'actual', value: diag.actual.verdict === 'halts' ? 1 : 0 }, { type: 'run' });
      for (let flip = 0; flip < 3; flip += 1) {
        const now = standoff(s);
        expect(now.says === 1).not.toBe(now.stops);
        s = reduceT03(s, { type: 'flip' });
      }
      expect(s.flips).toBe(3);
    });
  });

  it('sample manuals can be tried until the trickster is built, and change no answer', () => {
    let s = reduceT03(createT03State(), { type: 'try', sample: 1 });
    expect(s.tray).toBe(1);
    expect(verdictOf(s)).toEqual({ built: false, says: null, actual: null, ran: false });
    s = reduceT03(s, { type: 'build' });
    expect(s.tray).toBeNull();
    expect(reduceT03(s, { type: 'try', sample: 0 })).toBe(s);
  });
});

describe('T04 how many, how long', () => {
  it('a machine a thousand times faster reaches three more cities in the same hour', () => {
    expect(SPEEDS.map(citiesInTime)).toEqual([16, 16, 17, 18, 19]);
    for (const x of SPEEDS) {
      const n = citiesInTime(x);
      expect(bruteSeconds(n) / x).toBeLessThanOrEqual(3600);
      expect(bruteSeconds(n + 1) / x).toBeGreaterThan(3600);
    }
    expect(citiesWithin(1, 1)).toBe(3);
  });

  it('the pile is as large as its boxes: 20 cities stand 39 km high', () => {
    expect(10 ** pileEdgeLog(log10Big(countTours(N_MAX)))).toBeCloseTo(Math.cbrt(Number(countTours(N_MAX))) * 0.1, -1);
    expect(10 ** pileEdgeLog(3)).toBeCloseTo(1);
    expect(10 ** pileEdgeLog(log10Big(countTours(N_MAX)))).toBeGreaterThan(4 * 8849);
  });

  it('a route and the same route backwards light one box', () => {
    expect(routeKey([0, 1, 2, 3])).toBe(routeKey([0, 3, 2, 1]));
    for (const r of TSP_ROUNDS) {
      const n = r.map.names.length;
      expect(new Set(enumerateTours(n).map(routeKey)).size).toBe(Number(countTours(n)));
    }
  });

  it('found routes, the survey and the speed are play, not answers', () => {
    let s = createT04State();
    for (const city of [2, 1, 3]) s = reduceT04(s, { type: 'visit', city });
    s = reduceT04(s, { type: 'survey' });
    expect(s.found[0]).toEqual([routeKey([0, 2, 1, 3])]);
    expect(gradeT04(s).checks[0].passed).toBe(solutionOf(0).bestLength === 13 && routeKey([0, 2, 1, 3]) === routeKey(solutionOf(0).best));
    const back = createT04State(JSON.parse(JSON.stringify(serializeT04(s))));
    expect(back.surveyed).toEqual([false, false]);
    expect(back.found[0]).toEqual(s.found[0]);
    expect(reduceT04(s, { type: 'speed', index: 9 })).toBe(s);
  });

  it('the wall gives out before the lever does, and no box stands in a doorway', () => {
    expect(countTours(OUTGROWN) > BigInt(BOXES.length)).toBe(true);
    expect(countTours(OUTGROWN - 1) <= BigInt(BOXES.length)).toBe(true);
    for (const b of BOXES) for (const s of STATIONS) expect(Math.hypot(b.x - s - DOOR.x, b.y - DOOR.y)).toBeGreaterThan(DOOR.r - 0.1);
  });

  it('says long times in words', () => {
    expect(durationText(44)).toBe('44 秒');
    expect(durationText(6.08e7)).toBe('1.9 年');
    expect(durationOfLog(100)).toBe('10 的 92 次方年');
    expect(bigText(43_000)).toBe('4.3 万');
    expect(raised('6.08×10^16')).toBe('6.08×10¹⁶');
    expect([takes('44 秒'), takes('不到 1 秒')]).toEqual(['要 44 秒', '不到 1 秒']);
  });
});

describe('T05 on the dial', () => {
  it('pushing the lock along the key walks the dial to the exponent', () => {
    for (const [tab, x] of [['enc', 5], ['dec', 29]] as const) {
      let s = reduceT05(solved(), { type: 'tab', tab: 'keys' });
      s = reduceT05(s, { type: 'tab', tab });
      const n = keyTeeth(s).length;
      for (let i = 0; i < n; i += 1) {
        expect(nextTooth(s)).toBe(keyTeeth(s)[i].op);
        s = reduceT05(s, { type: 'turnKey' });
      }
      expect(s.ring.k).toBe(x);
      expect(nextTooth(s)).toBe('done');
      expect(reduceT05(s, { type: 'turnKey' })).toBe(s);
      expect(nextTooth(reduceT05(s, { type: 'mul' }))).toBe('off');
    }
  });

  it('no key on offer opens its own lock, and every letter of both messages changes', () => {
    const n = BigInt(MOD);
    const usable = E_CHOICES.filter((e) => trueD(e) !== null);
    expect(usable).toEqual([5, 11]);
    for (const e of usable) {
      const lock = (m: number) => encrypt(BigInt(m), BigInt(e), n);
      expect(triesToOpen(BigInt(e), n)).not.toBe(e);
      for (const m of [...codes(MESSAGE), ...codes(REPLY)]) {
        expect(lock(m)).not.toBe(BigInt(m));
        // locked twice with the key everybody has, it is still not the letter
        expect(modPow(lock(m), BigInt(e), n)).not.toBe(BigInt(m));
      }
    }
    // the textbook's 91 is where that goes wrong: the public key is the first one that fits
    expect(triesToOpen(5n, 91n)).toBe(5);
    expect(triesToOpen(11n, 91n)).toBe(11);
  });

  it('a small lock is picked after twenty or thirty tries, and says so', () => {
    expect(triesToOpen(5n, 95n)).toBe(29);
    expect(triesToOpen(11n, 95n)).toBe(23);
    for (const e of [5n, 11n]) {
      for (let m = 0n; m < 95n; m += 1n) expect(modPow(modPow(m, e, 95n), BigInt(triesToOpen(e, 95n)!), 95n)).toBe(m);
      expect(TRY_GUESSES[guessFor(triesToOpen(e, 95n)!)]).toBe('要试二三十次');
    }
    let s = solved();
    s = reduceT05(s, { type: 'guess', index: 1 });
    // going on by itself starts once there is a guess, and stops when the door is open
    s = reduceT05(s, { type: 'rush', on: true });
    for (let i = 0; i < 28; i += 1) s = reduceT05(s, { type: 'tryKey' });
    expect(s).toMatchObject({ tried: 28, rush: true });
    for (let i = 0; i < 20; i += 1) s = reduceT05(s, { type: 'tryKey' });
    expect(s).toMatchObject({ tried: 29, rush: false });
    expect(reduceT05(s, { type: 'rush', on: true })).toBe(s);
    expect(s.tried).toBe(thiefNeeds(s));
    expect(lastTry(s)).toMatchObject({ value: 72, letter: 'H' });
    expect(reduceT05(s, { type: 'guess', index: 0 }).guess).toBe(1);
    // nothing of it is saved or graded
    expect(serializeT05(s)).toEqual(serializeT05(solved()));
  });

  it('a wrong key may land on a letter, but that letter does not lock to the stolen number', () => {
    for (const e of [5, 11]) {
      let s = reduceT05(reduceT05(solved(), { type: 'pickE', e }), { type: 'guess', index: 1 });
      let letters = 0;
      while (s.tried + 1 < thiefNeeds(s)) {
        s = reduceT05(s, { type: 'tryKey' });
        const { value, letter, stolen } = lastTry(s);
        if (letter === null) continue;
        letters += 1;
        expect(modPow(BigInt(value), BigInt(e), BigInt(MOD))).not.toBe(BigInt(stolen));
      }
      expect(letters).toBeGreaterThan(0);
    }
  });

  it('every byte can be locked on 95 cells in two halves, changes, and comes back', () => {
    for (const e of [5n, 11n]) {
      const k = makeKeys(COURSE_KEYS.p, COURSE_KEYS.q, e);
      if (!k.ok) throw new Error('key');
      for (let b = 0; b < 256; b += 1) {
        const { plain, locked } = lockByte(b, e);
        expect(plain.every((x, i) => x >= PAD && x < MOD && locked[i] !== x)).toBe(true);
        expect(openByte(locked, k.keys.d)).toBe(b);
      }
    }
    expect(openByte([0, 0])).toBeNull();
  });

  it('the hand counts every turn: it ends on the remainder', () => {
    for (const m of [51, 52, 72, 73]) for (const x of [5n, 29n]) expect((1 + cellsTo(m, x)) % MOD).toBe(Number(modPow(BigInt(m), x, 95n)));
  });
});

describe('shapes', () => {
  it('drums turn the short way round', () => {
    expect(shortWay(0, 9, 10)).toBe(-1);
    expect(shortWay(9, 0, 10)).toBe(1);
    expect(shortWay(2, 5, 10)).toBe(3);
  });

  it('a ribbon keeps its width and its printed cells while it bends', () => {
    const across = [0, 0, 1] as const;
    const g = ribbon([{ at: [0, 0, 0], across, width: 1 }, { at: [4, 0, 0], across, width: 1 }, { at: [6, 3, 0], across, width: 1 }], 0, 1, 80);
    const p = g.getAttribute('position');
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 2) expect(a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, i + 1))).toBeCloseTo(1, 5);
    const uv = g.getAttribute('uv');
    expect(uv.getX(uv.count - 1)).toBeGreaterThan(7);
    expect(uv.getX(uv.count - 1)).toBeLessThan(8.5);
  });

  it('acts stand a whole number of roof bays apart', () => {
    for (const s of ATTIC) expect(Math.abs(s / 4.4 - Math.round(s / 4.4))).toBeLessThan(1e-9);
  });
});
