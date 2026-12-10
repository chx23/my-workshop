import { describe, expect, it } from 'vitest';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { MEM_MAP } from '../../src/worlds/cpu/engine/isa.ts';
import { levels } from '../../src/worlds/cpu/index.ts';
import R04 from '../../src/worlds/cpu/levels/R04.level.tsx';
import V02 from '../../src/worlds/cpu/levels/V02.level.tsx';

const V02mod = () => V02;
import { getRiscLevel } from '../../src/worlds/cpu/levels/riscLevels.ts';
import {
  createRiscState,
  currentLine,
  editScript,
  gradeRisc,
  parseRiscDraftV3,
  reduceRisc,
  serializeRiscDraft,
  type RiscAction,
} from '../../src/worlds/cpu/levels/riscRuntime.ts';

const spec = getRiscLevel('R04');

describe('CS-RISC-16 level runtime', () => {
  it('boots lazily and steps the real machine one micro-phase at a time', () => {
    let s = createRiscState('R04');
    expect(s.assembled.ok).toBe(true);
    expect(s.machine).toBeNull();
    s = reduceRisc(s, { type: 'step', unit: 'phase' });
    expect(s.machine?.lastPhase).toBe('FETCH');
    expect(s.machine?.cycle).toBe(1);
    const before = s.machine;
    s = reduceRisc(s, { type: 'step', unit: 'phase' });
    expect(s.machine).not.toBe(before);
    expect(before?.cycle).toBe(1);
    expect(s.machine?.cycle).toBe(2);
    expect(s.tick).toBe(2);
  });

  it('editing the source re-assembles and drops the stale machine', () => {
    let s = reduceRisc(createRiscState('R04'), { type: 'run' });
    expect(s.machine?.halted).toBe(true);
    s = reduceRisc(s, { type: 'edit', source: 'main:\n  BOGUS R1\n' });
    expect(s.machine).toBeNull();
    expect(s.assembled.ok).toBe(false);
    expect(reduceRisc(s, { type: 'run' })).toBe(s);
  });

  it('run stops at a breakpoint line and resumes to HLT', () => {
    let s = reduceRisc(createRiscState('R04', { source: spec.referenceSource }), { type: 'selectInputs', index: 0 });
    const mulLine = spec.referenceSource.split('\n').findIndex((l) => l.includes('MUL R0')) + 1;
    s = reduceRisc(s, { type: 'toggleBreakpoint', line: mulLine });
    s = reduceRisc(s, { type: 'run' });
    expect(s.machine?.pausedAtBreakpoint).toBe(true);
    expect(currentLine(s)).toBe(mulLine);
    expect(s.machine?.callStackTrace.length).toBe(1);
    s = reduceRisc(s, { type: 'toggleBreakpoint', line: mulLine });
    s = reduceRisc(s, { type: 'run' });
    expect(s.machine?.halted).toBe(true);
    expect(s.machine?.outNum).toEqual([50]);
    expect(s.machine?.sp).toBe(MEM_MAP.STACK_INIT_SP);
  });

  it('play stops by itself when the program halts', () => {
    let s = reduceRisc(createRiscState('R04', { source: spec.referenceSource }), { type: 'play', on: true });
    expect(s.playing).toBe(true);
    for (let i = 0; i < 500 && s.playing; i += 1) s = reduceRisc(s, { type: 'step', unit: 'instruction' });
    expect(s.playing).toBe(false);
    expect(s.machine?.halted).toBe(true);
  });

  it('drafts round-trip and junk drafts fall back to the starter', () => {
    const s = reduceRisc(reduceRisc(createRiscState('R04'), { type: 'edit', source: 'main:\n  HLT\n' }), { type: 'toggleBreakpoint', line: 2 });
    const draft = serializeRiscDraft(s);
    const back = createRiscState('R04', JSON.parse(JSON.stringify(draft)));
    expect(back.source).toBe('main:\n  HLT\n');
    expect(back.breakpoints).toEqual([2]);
    expect(parseRiscDraftV3({ source: 42 })).toBeNull();
    expect(parseRiscDraftV3(null)).toBeNull();
    expect(createRiscState('R04', { source: 7 }).source).toBe(spec.starterSource);
  });

  it('grades with the real engine: starter fails, reference passes with 3 stars', () => {
    const starter = gradeRisc(createRiscState('R04'));
    expect(starter.passed).toBe(false);
    expect(starter.checks.some((c) => !c.passed)).toBe(true);
    expect(starter.focus).toMatchObject({ kind: 'case', publicIndex: 0 });

    const ref = gradeRisc(createRiscState('R04', { source: spec.referenceSource }));
    expect(ref.passed).toBe(true);
    expect(ref.stars).toBe(3);
    expect(ref.checks).toHaveLength(spec.testCases.length);
  });

  it('reports assembler diagnostics as failed checks with focus lines', () => {
    const g = gradeRisc(createRiscState('R04', { source: 'main:\n  ADD R1\n  HLT\n' }));
    expect(g.passed).toBe(false);
    expect(g.focus).toMatchObject({ kind: 'diagnostics' });
    expect(g.checks[0].label).toContain('第 2 行');
  });

  it('editScript walks from one source to another in visible hunks', () => {
    const steps = editScript('a\nb\nc', 'a\nB\nc\nd');
    const last = steps[steps.length - 1].action as Extract<RiscAction, { type: 'edit' }>;
    expect(last.source).toBe('a\nB\nc\nd');
    expect(steps.length).toBe(2);
  });
});

describe('R04 level module', () => {
  it('is registered as a lazy level of the cpu world', async () => {
    expect(Object.keys(levels)).toContain('R04');
    const mod = await levels.R04();
    expect(mod.id).toBe('R04');
    expect(mod.brief.hints).toHaveLength(3);
  });

  it('auto-solve script ends in a state the real grader accepts', async () => {
    const result = await gradeAutoSolve(R04);
    expect(result.passed).toBe(true);
  });

  it('auto-solve walks the first call: stack grows during square and is balanced after RET', () => {
    const initial = R04.createInitialState();
    const script = R04.autoSolve(initial);
    const runIdx = script.findIndex((s) => s.action.type === 'run');
    expect(runIdx).toBe(script.length - 1);
    const beforeRun = applyActions(R04, initial, script.slice(0, runIdx));
    const m = beforeRun.machine!;
    expect(m.stats.callCount).toBe(1);
    expect(m.stats.retCount).toBe(1);
    expect(m.callStackTrace).toHaveLength(0);
    // Back in main with the argument slot still pushed (caller cleans it next).
    expect(m.sp).toBe(MEM_MAP.STACK_INIT_SP - 1);
    expect(m.regs[0]).toBe(9);

    const final = applyActions(R04, initial, script);
    expect(final.machine?.outNum).toEqual([50]);
    expect(final.machine?.sp).toBe(MEM_MAP.STACK_INIT_SP);
  });

  it('auto-solve starts over from the starter even after the player edited', () => {
    const edited = R04.reduce(R04.createInitialState(), { type: 'edit', source: 'garbage' });
    const final = applyActions(R04, edited, R04.autoSolve(edited));
    expect(gradeRisc(final).passed).toBe(true);
  });
});

describe('every cpu lesson', () => {
  const lessonIds = Object.keys(levels);

  it.each(lessonIds)('%s: auto-solve passes the real grader, starter does not, demo pacing is 15–40 s', async (id) => {
    const mod = await levels[id]();
    expect(mod.id).toBe(id);
    expect(mod.brief.hints).toHaveLength(3);
    const initial = mod.createInitialState();
    const script = mod.autoSolve(initial);
    if (id.startsWith('S-')) {
      expect(script).toHaveLength(0);
      return;
    }
    expect((await mod.grade(initial)).passed).toBe(false);
    expect((await gradeAutoSolve(mod)).passed).toBe(true);
    const total = script.reduce((s, a) => s + a.delayMs, 0);
    expect(total).toBeGreaterThanOrEqual(15000);
    expect(total).toBeLessThanOrEqual(40000);
    expect(script.every((a) => (a.caption ?? '').length > 0)).toBe(true);
    // Drafts round-trip.
    if (mod.serializeDraft) {
      const done = applyActions(mod, initial, script);
      const back = mod.createInitialState(JSON.parse(JSON.stringify(mod.serializeDraft(done))));
      expect((await mod.grade(back)).passed).toBe(true);
    }
  });
});

describe('CS-RISC-16 demo scripts show the interesting part', () => {
  const beforeLastRun = async (id: string) => {
    const mod = await levels[id]();
    const initial = mod.createInitialState();
    const script = mod.autoSolve(initial);
    const frames: ReturnType<typeof mod.createInitialState>[] = [];
    script.reduce((s, step) => {
      const next = mod.reduce(s, step.action);
      frames.push(next);
      return next;
    }, initial);
    return frames;
  };

  it('R02 single-steps into the CMP that overflows (V = 1, N = 0)', async () => {
    const frames = await beforeLastRun('R02');
    expect(frames.some((f) => f.machine?.flags.V && !f.machine.flags.N && f.machine.decodedIr?.mnemonic === 'CMP')).toBe(true);
  });

  it('R05 stops at the base case with six fact frames on the stack', async () => {
    const frames = await beforeLastRun('R05');
    const deepest = Math.max(...frames.map((f) => f.machine?.callStackTrace.length ?? 0));
    expect(deepest).toBe(6);
    const paused = frames.find((f) => f.machine?.pausedAtBreakpoint);
    expect(paused?.machine?.callStackTrace.length).toBe(6);
  });

  it('R06 draws the X row by row before the final run', async () => {
    const frames = await beforeLastRun('R06');
    const lit = frames.map((f) => (f.machine ? Array.from(f.machine.framebuffer).filter((v) => v !== 0).length : 0));
    expect(lit).toContain(2);
    expect(lit).toContain(8);
    expect(lit[lit.length - 1]).toBe(32);
  });
});

describe('V8 textbook levels', () => {
  it('V01 grades by effect on probe machines: 5065 counts for R0 ← R5 + R6, 41AB does not count as MOVE', async () => {
    const { sameEffect, gradeV01, createV01State, reduceV01 } = await import('../../src/worlds/cpu/levels/v01Runtime.ts');
    expect(sameEffect(0x5065, 0x5056)).toBe(true);
    expect(sameEffect(0x41ab, 0x40ab)).toBe(false);
    expect(sameEffect(0x256c, 0x156c)).toBe(false);
    expect(sameEffect(0xb0cf, 0xbbcf)).toBe(false); // unconditional jump differs when RB ≠ R0
    let s = createV01State();
    s = reduceV01(s, { type: 'type', index: 0, text: '256C' });
    const g = gradeV01(s);
    expect(g.checks[0].passed).toBe(false);
    expect(g.checks[0].detail).toContain('把数 6C 直接装入 R5');
  });

  it('V02 a wrong prediction does not advance the machine; drafts replay through the engine', async () => {
    const { createV02State, reduceV02, gradeV02, serializeV02 } = await import('../../src/worlds/cpu/levels/v02Runtime.ts');
    let s = createV02State();
    s = reduceV02(s, { type: 'predict', dest: { kind: 'reg', index: 1 }, value: 0xa6 });
    s = reduceV02(s, { type: 'commit' });
    expect(s.machine.steps).toBe(0);
    expect(s.feedback?.ok).toBe(false);
    s = reduceV02(s, { type: 'predict', dest: { kind: 'reg', index: 0 }, value: 0xa6 });
    s = reduceV02(s, { type: 'commit' });
    expect(s.machine.steps).toBe(1);
    const back = createV02State(JSON.parse(JSON.stringify(serializeV02(s))));
    expect(back.machine.regs[0]).toBe(0xa6);
    expect(back.attempts).toHaveLength(2);
    // A forged "ok" attempt that the engine disagrees with is rejected.
    const forged = createV02State({ round: 0, attempts: [{ round: 0, step: 0, ok: true, dest: { kind: 'reg', index: 3 }, value: 1 }] });
    expect(forged.attempts).toHaveLength(0);
    expect(gradeV02(s).passed).toBe(false);
    const done = applyActions(V02mod(), s, V02mod().autoSolve(s));
    const g = gradeV02(done);
    expect(g.passed).toBe(true);
    expect(g.stars).toBe(2); // two slips: one from this test, one scripted in the demo
    expect(g.checks[0].detail).toContain('R2 = 4C');
  });

  it('V03 checks all 256 inputs and reports a counterexample', async () => {
    const { checkPuzzle, runChoice } = await import('../../src/worlds/cpu/levels/v03Runtime.ts');
    expect(checkPuzzle(0, { op: 'AND', mask: 0x0f, rot: 0 }).correct).toBe(256);
    // XOR 00 leaves x unchanged: right only for the 16 bytes whose high half is already 0.
    const partial = checkPuzzle(0, { op: 'XOR', mask: 0x00, rot: 0 });
    expect(partial.correct).toBe(16);
    expect(partial.firstWrong).toBe(0b10110110);
    expect(runChoice({ op: 'ROT', mask: 0, rot: 3 }, 0b10110000)).toBe(0b00010110);
  });

  it('V04 accepts equivalent fills (5434, 8650) and shows the exam overflow case after passing', async () => {
    const { createV04State, gradeV04, fillBlanks, V04_STARTER } = await import('../../src/worlds/cpu/levels/v04Runtime.ts');
    const alt = fillBlanks(V04_STARTER, 5).replace('8A: 5443', '8A: 5434').replace('90: 8605', '90: 8650');
    const g = gradeV04(createV04State({ source: alt }));
    expect(g.passed).toBe(true);
    const obs = g.checks[g.checks.length - 1];
    expect(obs.label).toContain('C5');
    expect(obs.detail).toContain('溢出');
    const mnemonic = fillBlanks(V04_STARTER, 5).replace('84: 23FF', '84: LOAD R3, FF');
    expect(gradeV04(createV04State({ source: mnemonic })).passed).toBe(true);
    const wrongJump = fillBlanks(V04_STARTER, 5).replace('92: B698', '92: B094');
    expect(gradeV04(createV04State({ source: wrongJump })).passed).toBe(false);
  });
});

describe('R07 pipeline level', () => {
  it('needs both forwarding and reordering, and rejects reorders that change the output', async () => {
    const { createR07State, gradeR07, reduceR07, r07Schedule } = await import('../../src/worlds/cpu/levels/r07Runtime.ts');
    const s0 = createR07State();
    expect(r07Schedule(s0).totalCycles).toBe(24);
    const fwd = reduceR07(s0, { type: 'forwarding', on: true });
    expect(r07Schedule(fwd).totalCycles).toBe(16);
    expect(gradeR07(fwd).passed).toBe(false);
    const moved = reduceR07(reduceR07(s0, { type: 'move', from: 3, to: 4 }), { type: 'move', from: 4, to: 5 });
    expect(gradeR07(moved).checks[0].passed).toBe(true);
    expect(gradeR07(moved).passed).toBe(false); // 21 cycles without forwarding
    const both = reduceR07(moved, { type: 'forwarding', on: true });
    const g = gradeR07(both);
    expect(g.passed).toBe(true);
    expect(r07Schedule(both).stallCycles).toBe(0);
    // MUL before SUB reads a stale R3: fewer cycles cannot pass if the output changes.
    const broken = reduceR07(both, { type: 'move', from: 7, to: 6 });
    const gb = gradeR07(broken);
    expect(gb.passed).toBe(false);
    expect(gb.checks[0].detail).toContain('原程序输出 60');
    // Drafts with an invalid permutation fall back to the original order.
    expect(createR07State({ order: [0, 0, 1, 2, 3, 4, 5, 6, 7], forwarding: true }).order).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('R08 cache level', () => {
  it('hit rates come from the real access trace: only row order with 8-word blocks reaches 85%', async () => {
    const { createR08State, gradeR08, r08Cache, r08Run, R08_SUM } = await import('../../src/worlds/cpu/levels/r08Runtime.ts');
    for (const o of ['row', 'col'] as const) {
      const run = r08Run(o);
      expect(run.output).toEqual([R08_SUM]);
      expect(run.accesses).toHaveLength(64);
    }
    expect(r08Run('col').accesses.slice(0, 3).map((a) => a.addr)).toEqual([0x600, 0x608, 0x610]);
    expect([0, 1, 2, 3].map((c) => r08Cache('row', c).hitRate)).toEqual([0, 0.5, 0.75, 0.875]);
    expect([0, 1, 2, 3].map((c) => r08Cache('col', c).hitRate)).toEqual([0, 0, 0, 0]);
    expect(gradeR08(createR08State({ order: 'row', config: 2 })).passed).toBe(false);
    expect(gradeR08(createR08State({ order: 'col', config: 3 })).passed).toBe(false);
    expect(gradeR08(createR08State({ order: 'row', config: 3 })).passed).toBe(true);
  });
});
