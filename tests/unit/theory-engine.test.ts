import { describe, expect, it } from 'vitest';
import {
  BB_COPY,
  BB_MULTIPLY,
  decideTermination,
  parseBareBones,
  runBareBones,
  type BbProgram,
} from '../../src/worlds/theory/engine/barebones.ts';
import {
  DECIDERS,
  SAMPLE_PROGRAMS,
  buildNewHalting,
  deciderById,
  diagonalTable,
  diagonalize,
  encodeProgram,
  runProgram,
} from '../../src/worlds/theory/engine/halting.ts';
import { COURSE_KEYS, decrypt, egcd, egcdTable, encrypt, gcd, isPrime, makeKeys, modInverse, modPow, powPlan } from '../../src/worlds/theory/engine/rsa.ts';
import {
  COURSE_MAP,
  bruteForce,
  countTours,
  enumerateTours,
  factorial,
  log10Big,
  mapFromPoints,
  reverseTour,
  sciText,
  tourLength,
  validTour,
  verifyWithinBudget,
} from '../../src/worlds/theory/engine/tsp.ts';
import {
  ADD_ONE_MACHINE,
  ANY,
  BLANK,
  readAt,
  rightStar,
  runTm,
  tapeFromString,
  tapeToString,
  validateMachine,
  writeAt,
  type TmMachine,
} from '../../src/worlds/theory/engine/turing.ts';

function runAddOne(text: string) {
  return runTm(ADD_ONE_MACHINE, tapeFromString(text), rightStar(text));
}

function prog(src: string): BbProgram {
  const p = parseBareBones(src);
  if (!p.ok) throw new Error(p.errors.map((e) => `${e.line}: ${e.message}`).join('\n'));
  return p.program;
}

describe('Turing machine: Brookshear Figure 12.3 add-one machine', () => {
  it('reproduces the textbook trace *101* → *110* configuration by configuration', () => {
    const run = runAddOne('*101*');
    expect(run.stop).toBe('halt');
    const seen = run.frames.map((f) => [f.state, tapeToString(f.tape), f.head]);
    expect(seen).toEqual([
      ['START', '*101*', 4],
      ['ADD', '*101*', 3],
      ['CARRY', '*100*', 2],
      ['RETURN', '*110*', 3],
      ['RETURN', '*110*', 4],
      ['HALT', '*110*', 4],
    ]);
    expect(run.steps).toBe(5);
    // the rule fired from each frame is the row of Figure 12.3 the book quotes
    const fired = run.frames.slice(0, -1).map((f) => {
      const r = ADD_ONE_MACHINE.rules[f.rule!];
      return `${r.state}/${r.read}`;
    });
    expect(fired).toEqual(['START/*', 'ADD/1', 'CARRY/0', 'RETURN/0', 'RETURN/*']);
    expect(run.final.rule).toBeNull();
  });

  it('adds one to every number 0..63 written between stars', () => {
    for (let v = 0; v < 64; v += 1) {
      const bits = v.toString(2);
      const run = runAddOne(`*${bits}*`);
      expect(run.stop).toBe('halt');
      const out = tapeToString(run.final.tape);
      expect(out.startsWith('*') && out.endsWith('*')).toBe(true);
      expect(parseInt(out.slice(1, -1), 2), bits).toBe(v + 1);
    }
  });

  it('overflow grows the tape to the left: *111* → *1000*, via OVERFLOW and the ANY rule', () => {
    const run = runAddOne('*111*');
    expect(tapeToString(run.final.tape)).toBe('*1000*');
    expect(run.final.tape.left).toBe(-1);
    expect(run.frames.some((f) => f.state === 'OVERFLOW')).toBe(true);
    expect(run.final.head).toBe(4);
  });

  it('an empty number ** halts right away through ADD/*', () => {
    const run = runAddOne('**');
    expect(tapeToString(run.final.tape)).toBe('**');
    expect(run.stop).toBe('halt');
    expect(run.steps).toBe(2);
  });

  it('reports a stuck machine and a step-limit run', () => {
    const stuck: TmMachine = { start: 'S', halt: ['H'], alphabet: ['0', BLANK], rules: [{ state: 'S', read: '0', write: '0', move: 'R', next: 'S' }] };
    const r1 = runTm(stuck, tapeFromString('00'), 0);
    expect(r1.stop).toBe('stuck');
    expect(r1.steps).toBe(2);
    const forever: TmMachine = { start: 'S', halt: ['H'], alphabet: ['0', BLANK], rules: [{ state: 'S', read: ANY, write: '0', move: 'R', next: 'S' }] };
    const r2 = runTm(forever, tapeFromString(''), 0, 30);
    expect(r2.stop).toBe('limit');
    expect(r2.steps).toBe(30);
    expect(r2.frames).toHaveLength(31);
  });

  it('tape helpers read blanks outside the stretch and grow on write', () => {
    let t = tapeFromString('1');
    expect(readAt(t, -3)).toBe(BLANK);
    t = writeAt(t, -2, '0');
    expect(t).toEqual({ left: -2, cells: ['0', BLANK, '1'] });
    t = writeAt(t, 2, '1');
    expect(tapeToString(t)).toBe('0_1_1');
    expect(writeAt({ left: 0, cells: [] }, 5, 'x')).toEqual({ left: 5, cells: ['x'] });
  });

  it('validation flags duplicates, unknown symbols and rules leaving HALT', () => {
    expect(validateMachine(ADD_ONE_MACHINE)).toEqual([]);
    const bad: TmMachine = {
      start: 'S',
      halt: ['H'],
      alphabet: ['0', BLANK],
      rules: [
        { state: 'S', read: '0', write: '0', move: 'R', next: 'S' },
        { state: 'S', read: '0', write: '1', move: 'L', next: 'H' },
        { state: 'H', read: '0', write: '0', move: 'N', next: 'S' },
      ],
    };
    const msgs = validateMachine(bad).map((i) => i.message).join('\n');
    expect(msgs).toContain('两条规则');
    expect(msgs).toContain('不在字母表');
    expect(msgs).toContain('停机状态');
  });
});

describe('Bare Bones interpreter', () => {
  it('runs Figure 12.4 multiplication for small X, Y and restores Y', () => {
    const p = prog(BB_MULTIPLY);
    for (let x = 0; x <= 5; x += 1) {
      for (let y = 0; y <= 5; y += 1) {
        const r = runBareBones(p, { X: x, Y: y, Z: 9 });
        expect(r.status).toBe('halted');
        expect(r.vars.Z).toBe(BigInt(x * y));
        expect(r.vars.Y).toBe(BigInt(y));
        expect(r.vars.X).toBe(0n);
      }
    }
  });

  it('copies X to Y through an auxiliary variable and keeps X', () => {
    const p = prog(BB_COPY);
    const r = runBareBones(p, { X: 4, Y: 7 });
    expect(r.vars).toMatchObject({ X: 4n, Y: 4n, T: 0n });
  });

  it('textbook transfer loop moves X into Z; decr on 0 stays 0', () => {
    const r = runBareBones(prog('clear Z;\nwhile X not 0 do;\n  incr Z;\n  decr X;\nend;'), { X: 3 });
    expect(r.vars).toEqual({ Z: 3n, X: 0n });
    expect(runBareBones(prog('decr A; decr A;')).vars.A).toBe(0n);
  });

  it('records one frame per executed statement with its source line', () => {
    const r = runBareBones(prog('clear Z;\nwhile X not 0 do;\n  incr Z;\n  decr X;\nend;'), { X: 1 }, { trace: true });
    expect(r.frames!.map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 2, null]);
    expect(r.steps).toBe(6);
    expect(r.frames![3].vars).toEqual({ Z: 1n, X: 1n });
    expect(r.frames![6].vars).toEqual({ Z: 1n, X: 0n });
  });

  it('nested while pairs each end with the nearest open while; free format allows several per line', () => {
    const p = prog('while X not 0 do; while Y not 0 do; decr Y; end; decr X; end;');
    expect(p.ops.map((o) => o.kind)).toEqual(['while', 'while', 'decr', 'end', 'decr', 'end']);
    expect(runBareBones(p, { X: 2, Y: 3 }).vars).toEqual({ X: 0n, Y: 0n });
  });

  it('stops at the step limit for the textbook infinite loop', () => {
    const r = runBareBones(prog('incr X;\nwhile X not 0 do;\n  incr Z;\nend;'), {}, { limit: 100 });
    expect(r.status).toBe('limit');
    expect(r.steps).toBe(100);
  });

  it('reports errors with line numbers', () => {
    const cases: [string, number, string][] = [
      ['incr X;\nwhile X not 0 do;\nincr Y;', 2, '没有配对的 end'],
      ['clear X;\nend;', 2, '没有对应的 while'],
      ['incr X\nincr Y;', 1, '「incr X」后面缺少分号'],
      ['clear X;\nincr X', 2, '「incr X」后面缺少分号'],
      ['clear X;\n\nset X 3;', 3, '不认识「set」'],
      ['while X > 0 do;\nend;', 1, 'while X not 0 do;'],
      ['incr while;', 1, '不能当变量名'],
      ['incr X;;', 1, '多了一个分号'],
      ['incr X Y;', 1, '正好跟一个变量名'],
    ];
    for (const [src, line, msg] of cases) {
      const p = parseBareBones(src);
      expect(p.ok, src).toBe(false);
      if (p.ok) continue;
      expect(p.errors[0].line, src).toBe(line);
      expect(p.errors[0].message, src).toContain(msg);
    }
  });

  it('comments with // and # are ignored', () => {
    const p = prog('// copy\nincr X; # one\nincr X;');
    expect(runBareBones(p).vars.X).toBe(2n);
  });

  it('decideTermination proves loops only when the loop variable is never written', () => {
    expect(decideTermination(prog('incr X;\nwhile X not 0 do;\n  incr Z;\nend;')).verdict).toBe('loops');
    expect(decideTermination(prog('incr X;\nwhile X not 0 do;\n  decr X;\nend;')).verdict).toBe('halts');
    expect(decideTermination(prog('incr X;\nwhile X not 0 do;\n  incr X;\nend;'), {}, 50).verdict).toBe('unknown');
  });
});

describe('Halting problem demonstrator', () => {
  it('encodes programs as the ASCII codes of their characters', () => {
    expect(encodeProgram('incr X;')).toBe(BigInt('105110991143288 59'.replace(' ', '')));
    expect(encodeProgram('')).toBe(0n);
  });

  it('slides prog1 is not self-terminating, prog2 is', () => {
    const [p1, p2, p3, p4] = SAMPLE_PROGRAMS;
    expect(runProgram(p1, p1).verdict).toBe('loops');
    expect(runProgram(p2, p2).verdict).toBe('halts');
    expect(runProgram(p3, p3).verdict).toBe('loops');
    expect(runProgram(p4, p4).verdict).toBe('halts');
  });

  it('the diagonal construction defeats every candidate decider', () => {
    for (const d of DECIDERS) {
      const diag = diagonalize(d);
      expect(diag.actual.verdict, d.id).not.toBe('unknown');
      expect(diag.contradiction, d.id).toBe(true);
      // new_halting stops exactly when D says it won't
      expect(diag.actual.verdict === 'halts', d.id).toBe(diag.says === 0);
    }
  });

  it('some deciders are right on every sample yet still lose on new_halting', () => {
    for (const id of ['simulate', 'static']) {
      const t = diagonalTable(deciderById(id)!);
      const samples = SAMPLE_PROGRAMS.length;
      for (let i = 0; i < samples; i += 1) {
        const truth = t.cells[i][i] === 'halts' ? 1 : 0;
        expect(t.predictions[i], `${id} on ${t.programs[i].id}`).toBe(truth);
      }
      const q = samples;
      expect(t.predictions[q]).not.toBe(t.cells[q][q] === 'halts' ? 1 : 0);
    }
  });

  it('new_halting flips the decider on every input (row = opposite of D)', () => {
    const d = deciderById('nowhile')!;
    const nh = buildNewHalting(d);
    for (const input of SAMPLE_PROGRAMS) {
      const r = runProgram(nh, input);
      expect(r.x).toBe(d.decide(input).says);
      expect(r.verdict).toBe(r.x === 1 ? 'loops' : 'halts');
    }
  });
});

describe('TSP brute force', () => {
  it('course map: 3 distinct tours, shortest A-B-C-D-A = 13', () => {
    const s = bruteForce(COURSE_MAP);
    expect(s.examined).toBe(3);
    expect(s.best).toEqual([0, 1, 2, 3]);
    expect(s.bestLength).toBe(13);
    expect([...s.lengths].sort((a, b) => a - b)).toEqual([13, 14, 19]);
  });

  it('enumerates (n−1)!/2 tours with no reversed duplicates', () => {
    for (let n = 3; n <= 7; n += 1) {
      const tours = enumerateTours(n);
      expect(BigInt(tours.length)).toBe(countTours(n));
      const keys = new Set(tours.map((t) => t.join(',')));
      for (const t of tours) expect(keys.has(reverseTour(t).join(','))).toBe(false);
    }
  });

  it('growth: slide values 2! = 2, 5! = 120, 69! ≈ 1.71×10^98', () => {
    expect(factorial(2)).toBe(2n);
    expect(factorial(5)).toBe(120n);
    expect(sciText(factorial(69))).toBe('1.71×10^98');
    expect(log10Big(factorial(69))).toBeCloseTo(98.233, 2);
    expect(countTours(15)).toBe(43_589_145_600n);
    expect(countTours(2)).toBe(1n);
  });

  it('big counts are rounded, not cut, and nine point nine nine six becomes one power more', () => {
    expect(sciText(countTours(15))).toBe('4.36×10^10');
    expect(sciText(1_234_999n)).toBe('1.23×10^6');
    expect(sciText(1_235_000n)).toBe('1.24×10^6');
    expect(sciText(9_994_999n)).toBe('9.99×10^6');
    expect(sciText(9_996_000n)).toBe('1.00×10^7');
    expect(sciText(9_996n * 10n ** 30n)).toBe('1.00×10^34');
    expect(sciText(999_999n)).toBe('999999');
  });

  it('tour checks and Euclidean maps', () => {
    expect(validTour(COURSE_MAP, [0, 1, 2, 3])).toBe(true);
    expect(validTour(COURSE_MAP, [1, 0, 2, 3])).toBe(false);
    expect(validTour(COURSE_MAP, [0, 1, 1, 3])).toBe(false);
    expect(tourLength(COURSE_MAP, [0, 2, 1, 3])).toBe(19);
    expect(verifyWithinBudget(COURSE_MAP, [0, 1, 3, 2], 14)).toBe(true);
    expect(verifyWithinBudget(COURSE_MAP, [0, 2, 1, 3], 14)).toBe(false);
    const sq = mapFromPoints(['a', 'b', 'c', 'd'], [[0, 0], [3, 0], [3, 4], [0, 4]]);
    expect(sq.dist[0][2]).toBe(5);
    expect(bruteForce(sq).bestLength).toBe(14);
  });
});

describe('RSA with small primes', () => {
  it('the keys of the level: p=5, q=19 → n=95, φ=72, e=5 → d=29', () => {
    const k = makeKeys(5n, 19n, 5n);
    expect(k.ok).toBe(true);
    if (!k.ok) return;
    expect(k.keys).toEqual(COURSE_KEYS);
    expect((k.keys.e * k.keys.d) % k.keys.phi).toBe(1n);
  });

  it('textbook keys: p=7, q=13 → n=91, φ=72, e=5 → d=29', () => {
    expect(makeKeys(7n, 13n, 5n)).toEqual({ ok: true, keys: { p: 7n, q: 13n, n: 91n, phi: 72n, e: 5n, d: 29n } });
  });

  it('textbook message 10111 (23) → 100 (4) → 23', () => {
    expect(23n ** 5n).toBe(6_436_343n);
    expect(encrypt(23n, 5n, 91n)).toBe(4n);
    expect(4n ** 29n).toBe(288_230_376_151_711_744n);
    expect(decrypt(4n, 29n, 91n)).toBe(23n);
  });

  it('every m < n round-trips', () => {
    for (let m = 0n; m < 91n; m += 1n) expect(decrypt(encrypt(m, 5n, 91n), 29n, 91n)).toBe(m);
    expect(() => encrypt(91n, 5n, 91n)).toThrow(RangeError);
  });

  it('extended Euclid gives the inverse and Bézout coefficients', () => {
    const { g, x, y } = egcd(5n, 72n);
    expect(g).toBe(1n);
    expect(5n * x + 72n * y).toBe(1n);
    expect(modInverse(5n, 72n)).toBe(29n);
    expect(modInverse(6n, 72n)).toBeNull();
    const rows = egcdTable(72n, 5n);
    for (const r of rows) expect(r.s * 72n + r.t * 5n).toBe(r.r);
    expect(gcd(72n, 30n)).toBe(6n);
  });

  it('key errors: non-primes, equal primes, e not coprime or out of range', () => {
    expect(makeKeys(8n, 13n, 5n)).toEqual({ ok: false, error: 'p-not-prime' });
    expect(makeKeys(7n, 7n, 5n)).toEqual({ ok: false, error: 'same-primes' });
    expect(makeKeys(7n, 13n, 6n)).toEqual({ ok: false, error: 'e-not-coprime' });
    expect(makeKeys(7n, 13n, 1n)).toEqual({ ok: false, error: 'e-range' });
    expect(isPrime(91n)).toBe(false);
    expect(isPrime(13n)).toBe(true);
  });

  it('square-and-multiply plan reaches the exponent and the modPow value', () => {
    const plan = powPlan(4n, 29n, 91n);
    expect(plan.map((s) => s.op)).toEqual(['mul', 'square', 'mul', 'square', 'mul', 'square', 'square', 'mul']);
    expect(plan[plan.length - 1]).toEqual({ op: 'mul', k: 29n, value: 23n });
    expect(modPow(23n, 5n, 91n)).toBe(4n);
    expect(modPow(5n, 0n, 7n)).toBe(1n);
  });
});
