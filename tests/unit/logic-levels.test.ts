import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { COL_GAP, layeredLayout } from '../../src/worlds/logic/engine/arrange.ts';
import type { LogicLevelId } from '../../src/worlds/logic/engine/contracts.ts';
import { connect, createCircuit, validateCircuit } from '../../src/worlds/logic/engine/model.ts';
import { packageSelection } from '../../src/worlds/logic/engine/packaging.ts';
import { createProbe } from '../../src/worlds/logic/engine/probe.ts';
import { judge } from '../../src/worlds/logic/engine/simulator.ts';
import { levels } from '../../src/worlds/logic/index.ts';
import { LOGIC_LESSONS } from '../../src/worlds/logic/meta.ts';
import { L14_REFERENCE_ASSEMBLY } from '../../src/worlds/logic/levels/catalog.ts';
import { levelLibrary, visibleChips } from '../../src/worlds/logic/levels/chips.ts';
import {
  createCircuitState,
  feedingCone,
  focusSnapshot,
  fullLibrary,
  gradeCircuit,
  liveSnapshot,
  reduceCircuit,
  serializeCircuitDraft,
  starterState,
  type CircuitAction,
  type CircuitState,
  type LogicFocus,
} from '../../src/worlds/logic/levels/circuitRuntime.ts';
import { CASES, createProgramState, gradeProgram, reduceProgram, STARTER_SOURCE, type ProgramFocus } from '../../src/worlds/logic/levels/programRuntime.ts';
import { referenceCircuit, teachingLibrary } from '../../src/worlds/logic/levels/referenceCircuits.ts';

const CIRCUIT_IDS: readonly LogicLevelId[] = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12', 'L13'];

async function load(id: string): Promise<LevelModule> {
  const loader = levels[id];
  if (!loader) throw new Error(`missing ${id}`);
  return loader();
}

const run = (s: CircuitState, ...actions: CircuitAction[]) => actions.reduce(reduceCircuit, s);

describe('logic world registration', () => {
  it('registers a level module for every lesson in meta.ts', async () => {
    expect(Object.keys(levels).sort()).toEqual(LOGIC_LESSONS.map((l) => l.id).sort());
    for (const lesson of LOGIC_LESSONS) {
      const mod = await load(lesson.id);
      expect(mod.id).toBe(lesson.id);
      expect(mod.layout).toBe('workspace');
      expect(mod.brief.hints).toHaveLength(3);
      expect(mod.brief.goal.length).toBeGreaterThan(8);
      expect(mod.brief.takeaway.length).toBeGreaterThan(8);
    }
    // the first import compiles every scene of the world, which takes a while on a busy machine
  }, 30_000);
});

describe('every graded lesson: auto-solve passes the real judge, the starter does not', () => {
  for (const id of [...CIRCUIT_IDS, 'L14' as const]) {
    it(`${id}`, async () => {
      const mod = await load(id);
      const initial = mod.createInitialState();
      const before = await mod.grade(initial);
      expect(before.passed).toBe(false);
      expect(before.checks.length).toBeGreaterThan(0);

      const script = mod.autoSolve(initial);
      const total = script.reduce((s, a) => s + a.delayMs, 0);
      expect(total).toBeGreaterThanOrEqual(15000);
      expect(total).toBeLessThanOrEqual(40000);
      for (const step of script) expect(step.caption?.trim().length ?? 0).toBeGreaterThan(0);

      const after = await gradeAutoSolve(mod);
      expect(after.summary).toMatch(/全部/);
      expect(after.passed).toBe(true);
      expect(after.stars).toBe(3);
    }, 30000);
  }

  it('circuit demos start from any board (they reset first)', async () => {
    const mod = (await load('L04')) as LevelModule<CircuitState, CircuitAction>;
    let messy = mod.createInitialState();
    messy = run(
      messy,
      { type: 'addNode', id: 'junk', kind: 'AND', position: { x: 300, y: 300 } },
      { type: 'connect', id: 'jw', source: 'Cin', sourceHandle: 'out', target: 'Cout', targetHandle: 'in' }
    );
    expect(mod.autoSolve(messy)[0].action).toEqual({ type: 'reset' });
    const final = applyActions(mod, messy, mod.autoSolve(messy));
    expect((await mod.grade(final)).passed).toBe(true);
  });

  it('the sandbox has no demo and a legal starter passes', async () => {
    const mod = await load('S-LOGIC');
    const s = mod.createInitialState();
    expect(mod.autoSolve(s)).toEqual([]);
    expect((await mod.grade(s)).passed).toBe(true);
  });
});

describe('circuit reducer', () => {
  it('rejects a gate the lesson does not allow and keeps the board unchanged', () => {
    const s0 = starterState('L01');
    const s1 = run(s0, { type: 'addNode', id: 'n1', kind: 'NOT', position: { x: 200, y: 100 } });
    expect(s1.error).toMatch(/不允许使用 NOT/);
    expect(s1.circuit).toBe(s0.circuit);
  });

  it('rejects mismatched bit widths and double-driven inputs with a plain message', () => {
    const s0 = run(starterState('L04'), { type: 'addNode', id: 'x', kind: 'XOR', position: { x: 200, y: 100 } });
    const wide = run(s0, { type: 'connect', id: 'w1', source: 'A', sourceHandle: 'out', target: 'x', targetHandle: 'a' });
    expect(wide.error).toMatch(/位宽对不上：4 位/);
    const once = run(s0, { type: 'connect', id: 'w2', source: 'Cin', sourceHandle: 'out', target: 'x', targetHandle: 'a' });
    expect(once.error).toBeNull();
    const twice = run(once, { type: 'connect', id: 'w3', source: 'Cin', sourceHandle: 'out', target: 'x', targetHandle: 'a' });
    expect(twice.error).toMatch(/已经接了一根线/);
    expect(twice.circuit.wires).toHaveLength(1);
  });

  it('never removes fixed ports, but removes parts and their wires', () => {
    let s = run(
      starterState('L01'),
      { type: 'addNode', id: 'g', kind: 'NAND', position: { x: 200, y: 100 } },
      { type: 'connect', id: 'w1', source: 'A', sourceHandle: 'out', target: 'g', targetHandle: 'a' }
    );
    s = run(s, { type: 'remove', nodeIds: ['A', 'g'], wireIds: [] });
    expect(s.circuit.nodes.map((n) => n.id).sort()).toEqual(['A', 'Y']);
    expect(s.circuit.wires).toHaveLength(0);
  });

  it('clamps probe inputs to the pin width and ignores unknown pins', () => {
    const s = run(starterState('L04'), { type: 'setInput', port: 'A', value: 99 }, { type: 'setInput', port: 'Nope', value: 1 });
    expect(s.inputs.A).toBe(15);
    expect(s.inputs.Nope).toBeUndefined();
  });

  it('clocks registers through the real kernel and records a waveform', async () => {
    const mod = (await load('L06')) as LevelModule<CircuitState, CircuitAction>;
    const built = applyActions(mod, mod.createInitialState(), mod.autoSolve(mod.createInitialState()));
    let s = run(built, { type: 'resetClock' }, { type: 'setInputs', inputs: { D: 1, E: 1, R: 0 } });
    expect(liveSnapshot(s)!.outputs.Q).toBe(0);
    s = run(s, { type: 'clock' });
    expect(s.clock!.cycle).toBe(1);
    expect(liveSnapshot(s)!.outputs.Q).toBe(1);
    s = run(s, { type: 'setInputs', inputs: { D: 0, E: 0 } }, { type: 'clock' });
    expect(liveSnapshot(s)!.outputs.Q).toBe(1);
    s = run(s, { type: 'setInputs', inputs: { R: 1 } }, { type: 'clock' });
    expect(liveSnapshot(s)!.outputs.Q).toBe(0);
    expect(s.trace.map((f) => f.outputs.Q)).toEqual([1, 1, 0]);
    s = run(s, { type: 'resetClock' });
    expect(s.clock).toBeNull();
    expect(s.trace).toHaveLength(0);
  });

  it('packages selected gates into a chip with named ports, and the board still passes', async () => {
    const mod = (await load('L04')) as LevelModule<CircuitState, CircuitAction>;
    const s = applyActions(mod, mod.createInitialState(), mod.autoSolve(mod.createInitialState()));
    const def = s.custom['mine-fulladder@1'];
    expect(def.name).toBe('全加器');
    expect(def.inputs.map((p) => p.id)).toEqual(['A', 'B', 'Cin']);
    expect(def.outputs.map((p) => p.id)).toEqual(['Sum', 'Cout']);
    expect(s.circuit.nodes.filter((n) => n.componentKey === 'mine-fulladder@1')).toHaveLength(4);
    expect(judge(s.circuit, fullLibrary(s)).passed).toBe(true);
  });

  it('round-trips drafts and falls back to the starter on bad drafts', async () => {
    const mod = (await load('L04')) as LevelModule<CircuitState, CircuitAction>;
    const solved = applyActions(mod, mod.createInitialState(), mod.autoSolve(mod.createInitialState()));
    const draft = JSON.parse(JSON.stringify(serializeCircuitDraft(solved)));
    const back = createCircuitState('L04', draft);
    expect(back.circuit).toEqual(solved.circuit);
    expect(back.inputs).toEqual(solved.inputs);
    expect((await mod.grade(back)).passed).toBe(true);
    const starter = starterState('L04').circuit;
    expect(createCircuitState('L04', null).circuit).toEqual(starter);
    expect(createCircuitState('L04', { v: 2, circuit: solved.circuit }).circuit).toEqual(starter);
    expect(createCircuitState('L05', draft).circuit).toEqual(starterState('L05').circuit);
    const broken = { ...draft, circuit: { ...draft.circuit, wires: [...draft.circuit.wires, { ...draft.circuit.wires[0], id: 'dup' }] } };
    expect(createCircuitState('L04', broken).circuit).toEqual(starter);
  });
});

describe('grading feedback points at the first counterexample', () => {
  it('L01 wired straight through reports the failing input and the wire feeding Y', async () => {
    const s = run(starterState('L01'), { type: 'connect', id: 'direct', source: 'A', sourceHandle: 'out', target: 'Y', targetHandle: 'in' });
    const g = await gradeCircuit(s);
    expect(g.passed).toBe(false);
    const focus = g.focus as LogicFocus;
    expect(focus.kind).toBe('row');
    if (focus.kind !== 'row') return;
    expect(focus.mismatches).toEqual(['Y']);
    expect(focus.expected.Y).toBe(1 - focus.inputs.A);
    expect(g.checks[0].detail).toMatch(/Y 应为/);
    const snap = focusSnapshot(s, focus)!;
    expect(snap.outputs.Y).toBe(focus.actual.Y);
    expect([...feedingCone(s.circuit, focus.mismatches)]).toEqual(['direct']);
  });

  it('clocked lessons replay the failing step from the stimulus sequence', async () => {
    const s = run(
      starterState('L06'),
      { type: 'addNode', id: 'd', kind: 'DFF', position: { x: 300, y: 100 } },
      { type: 'connect', id: 'w1', source: 'D', sourceHandle: 'out', target: 'd', targetHandle: 'd' },
      { type: 'connect', id: 'w2', source: 'R', sourceHandle: 'out', target: 'd', targetHandle: 'rst' },
      { type: 'connect', id: 'w3', source: 'd', sourceHandle: 'q', target: 'Q', targetHandle: 'in' }
    );
    const g = await gradeCircuit(s);
    expect(g.passed).toBe(false);
    const focus = g.focus as LogicFocus;
    expect(focus.kind === 'row' && focus.scenarioId).toBeTruthy();
    if (focus.kind !== 'row') return;
    expect(focusSnapshot(s, focus)!.outputs.Q).toBe(focus.actual.Q);
  });

  it('an illegal board explains why instead of grading rows', async () => {
    const s = starterState('L13');
    const g = await gradeCircuit(s);
    expect(g.passed).toBe(false);
    expect(g.metrics?.find((m) => m.label === '元件')?.value).toBe('0');
  });
});

describe('chip library per lesson', () => {
  it('only offers chips from earlier lessons plus the given block', () => {
    const l10 = visibleChips('L10').map((c) => c.key);
    expect(l10).toContain('teaching-adder8@1');
    expect(l10).toContain('teaching-mux8@1');
    expect(l10).not.toContain('teaching-alu8@1');
    expect(l10).not.toContain('teaching-addsub8@1');
    expect(visibleChips('L05').map((c) => c.key)).not.toContain('teaching-subtractor4@1');
    expect(visibleChips('L01')).toHaveLength(0);
    expect(visibleChips('L06').map((c) => c.key)).not.toContain('teaching-register1@1');
  });

  it('includes every dependency so chips stay expandable and valid', () => {
    for (const id of [...CIRCUIT_IDS, 'S-LOGIC' as const]) {
      const lib = levelLibrary(id);
      for (const def of Object.values(lib)) for (const dep of def.dependencies) expect(lib[dep]).toBeDefined();
      expect(validateCircuit(createCircuit(id), lib)).toEqual([]);
    }
  });
});

describe('engine additions: probe, packaging, layout', () => {
  const lib = teachingLibrary();

  it('probe reports every top-level port, including chip outputs', () => {
    const ref = referenceCircuit('L04');
    const snap = createProbe(ref, lib).evaluate({ A: 15, B: 1, Cin: 0 });
    expect(snap.outputs).toMatchObject({ Sum: 0, Cout: 1 });
    const fa3 = ref.nodes.find((n) => n.alias === 'FA[3]')!;
    expect(snap.ports[`${fa3.id}:Cout`]).toBe(1);
    const fa0 = ref.nodes.find((n) => n.alias === 'FA[0]')!;
    expect(snap.ports[`${fa0.id}:Sum`]).toBe(0);
    const empty = createProbe(createCircuit('L01'), {}).evaluate({ A: 1 });
    expect(empty.outputs.Y).toBe('X');
  });

  it('probe carries register state across evaluations and replays sequences', () => {
    const ref = referenceCircuit('L08');
    const p = createProbe(ref, lib);
    const s1 = p.evaluate({ D: 5, E: 1, R: 0 }, null, true);
    const s2 = p.evaluate({ D: 9, E: 1, R: 0 }, s1.state, true);
    expect(s2.outputs).toMatchObject({ Stage1: 9, Q: 5 });
    const replay = p.replay(
      [
        { inputs: { D: 5, E: 1, R: 0 }, tick: true },
        { inputs: { D: 9, E: 1, R: 0 }, tick: true },
      ],
      1
    );
    expect(replay.outputs).toEqual(s2.outputs);
  });

  it('packageSelection is deterministic, dedupes fan-in and rejects ports', () => {
    let c = createCircuit('L01');
    c = { ...c, nodes: [...c.nodes, { id: 'g', type: 'NAND', label: 'NAND', position: { x: 200, y: 100 } }] };
    c = connect(c, 'A', 'out', 'g', 'a');
    c = connect(c, 'A', 'out', 'g', 'b');
    c = connect(c, 'g', 'out', 'Y', 'in');
    const req = { nodeIds: ['g'], name: '非门', key: 'mine-not@1', instanceId: 'chip', inputNames: ['X'], outputNames: ['Q'] };
    const a = packageSelection(c, {}, req);
    const b = packageSelection(c, {}, req);
    expect(a).toEqual(b);
    expect(a.circuit.wires.filter((w) => w.target === 'chip')).toHaveLength(1);
    expect(judge(a.circuit, a.library).passed).toBe(true);
    expect(() => packageSelection(c, {}, { ...req, nodeIds: ['A'] })).toThrow(/不能封装/);
    expect(() => packageSelection(c, a.library, req)).toThrow(/用过了/);
  });

  it('layered layout puts inputs first, outputs last and never overlaps parts', () => {
    for (const id of ['L04', 'L10', 'L13'] as const) {
      const ref = referenceCircuit(id);
      const pos = layeredLayout(ref, lib);
      const xs = ref.nodes.map((n) => pos[n.id].x);
      for (const n of ref.nodes) {
        if (n.type === 'INPUT') expect(pos[n.id].x).toBe(Math.min(...xs));
        if (n.type === 'OUTPUT') expect(pos[n.id].x).toBe(Math.max(...xs));
      }
      const seen = new Set(ref.nodes.map((n) => `${pos[n.id].x},${pos[n.id].y}`));
      expect(seen.size).toBe(ref.nodes.length);
    }
  });

  it('layered layout breaks loops through registers hidden inside chips', async () => {
    const mod = (await load('L13')) as LevelModule<CircuitState, CircuitAction>;
    const built = applyActions(mod, mod.createInitialState(), mod.autoSolve(mod.createInitialState()));
    const pos = layeredLayout(built.circuit, fullLibrary(built));
    const columns = new Set(Object.values(pos).map((p) => p.x));
    // 32 parts: the old relaxation drifted to ~400 columns around the PC / IR / phase rings.
    expect(columns.size).toBeLessThanOrEqual(built.circuit.nodes.length);
    expect(Math.max(...Object.values(pos).map((p) => p.x))).toBeLessThan(COL_GAP * 20);
  });
});

describe('L14 program runtime on the gate-level CPU', () => {
  it('the starter assembles but fails; assembly errors point at the line', async () => {
    const s = createProgramState();
    expect(s.source).toBe(STARTER_SOURCE);
    expect(s.assembled.ok).toBe(true);
    expect((await gradeProgram(s)).passed).toBe(false);
    const bad = reduceProgram(s, { type: 'edit', source: 'LOAD 240\nFLY 3\n' });
    const g = await gradeProgram(bad);
    expect(g.passed).toBe(false);
    expect((g.focus as ProgramFocus).kind).toBe('asm');
    expect(g.focus).toMatchObject({ line: 2 });
  });

  it('steps and runs the real netlist: the reference prints n..0 and backs n up', async () => {
    let s = reduceProgram(createProgramState(), { type: 'edit', source: L14_REFERENCE_ASSEMBLY });
    s = reduceProgram(s, { type: 'selectCase', index: 3 });
    s = reduceProgram(s, { type: 'step', unit: 'instruction' });
    expect(s.machine!.instructions).toBe(1);
    expect(s.machine!.pins.A).toBe(CASES[3].memory[240]);
    s = reduceProgram(s, { type: 'run' });
    expect(s.machine!.stop).toBe('halt');
    expect(s.machine!.outputs).toEqual(CASES[3].expectedOutput);
    expect(s.machine!.runtime.memories!.memory[242]).toBe(CASES[3].memory[240]);
    expect((await gradeProgram(s)).passed).toBe(true);
  });

  it('a program that forgets the backup fails with the case that broke', async () => {
    const wrong = L14_REFERENCE_ASSEMBLY.replace('STORE 242\n', '');
    const g = await gradeProgram(reduceProgram(createProgramState(), { type: 'edit', source: wrong }));
    expect(g.passed).toBe(false);
    expect((g.focus as ProgramFocus).kind).toBe('program');
    expect(g.checks.some((c) => /RAM\[242\]/.test(c.detail ?? ''))).toBe(true);
  });

  it('round-trips the draft and rejects junk drafts', () => {
    const s = reduceProgram(createProgramState(), { type: 'edit', source: 'HLT\n' });
    const back = createProgramState(JSON.parse(JSON.stringify({ source: s.source, caseIndex: 2 })));
    expect(back.source).toBe('HLT\n');
    expect(back.caseIndex).toBe(2);
    expect(createProgramState({ source: 42 }).source).toBe(STARTER_SOURCE);
    expect(createProgramState({ source: 'HLT', caseIndex: 99 }).caseIndex).toBe(3);
  });
});
