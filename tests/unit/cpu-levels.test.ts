import { describe, expect, it } from 'vitest';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { MEM_MAP } from '../../src/worlds/cpu/engine/isa.ts';
import { levels } from '../../src/worlds/cpu/index.ts';
import R04 from '../../src/worlds/cpu/levels/R04.level.tsx';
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
