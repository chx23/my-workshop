import { describe, expect, it } from 'vitest';
import { LOGIC_LESSONS as LOGIC_ITEMS } from '../../src/worlds/logic/meta.ts';
const LOGIC_LESSONS = LOGIC_ITEMS.filter((l) => l.kind === 'lesson');
import { assemble, disassemble } from '../../src/worlds/logic/engine/assembler.ts';
import {
  applyLogicAutoSolveFinalState,
  buildLogicAutoSolvePlan,
} from '../../src/worlds/logic/levels/autoSolvePlan.ts';
import { compileCombinational } from '../../src/worlds/logic/engine/combinationalEvaluator.ts';
import { encapsulateSelection, expandComponent } from '../../src/worlds/logic/engine/components.ts';
import type { Circuit, LogicLevelId, WorkerStatus } from '../../src/worlds/logic/engine/contracts.ts';
import {
  analyzeCircuitDiagnostics,
  attemptConnection,
  findUnconnectedInputPorts,
  recordBitWidthRejection,
} from '../../src/worlds/logic/engine/diagnostics.ts';
import { autoLayoutCircuit } from '../../src/worlds/logic/engine/layout.ts';
import {
  addGate,
  connect,
  createCircuit,
  setNodeAlias,
  validateCircuit,
} from '../../src/worlds/logic/engine/model.ts';
import { compileSequential } from '../../src/worlds/logic/engine/sequentialEvaluator.ts';
import { judge, replaySequence, simulate } from '../../src/worlds/logic/engine/simulator.ts';
import { createWorkerHealth } from '../../src/worlds/logic/runtime/workerClient.ts';
import {
  getLogicLevel,
  L14_REFERENCE_ASSEMBLY,
  LOGIC_LEVEL_SPECS,
  testSequences,
} from '../../src/worlds/logic/levels/catalog.ts';
import {
  programmingMachine,
  referenceCircuit,
  sessionIdentityKey,
  teachingLibrary,
} from '../../src/worlds/logic/levels/referenceCircuits.ts';

const ALL_MILESTONE_IDS: readonly LogicLevelId[] = [
  'L01',
  'L02',
  'L03',
  'L04',
  'L05',
  'L06',
  'L07',
  'L08',
  'L09',
  'L10',
  'L11',
  'L12',
  'L13',
  'L14',
];

describe('Gate-Level Logic Catalog Alignment', () => {
  it('matches all 14 platform catalog lesson IDs plus S-LOGIC sandbox', () => {
    expect(LOGIC_LESSONS.map((l) => l.id)).toEqual(ALL_MILESTONE_IDS);
    expect(LOGIC_LEVEL_SPECS.map((l) => l.id)).toEqual([...ALL_MILESTONE_IDS, 'S-LOGIC']);
  });
});

describe('All 14 Milestones (L01..L14) Real Gate-Level Reference Judge', () => {
  const lib = teachingLibrary();

  for (const levelId of ALL_MILESTONE_IDS) {
    it(`${levelId} legal gate-level reference circuit passes real judge()`, () => {
      const ref = referenceCircuit(levelId);
      expect(validateCircuit(ref, lib)).toEqual([]);
      const result = judge(ref, lib);
      expect(result.error).toBeUndefined();
      expect(result.rows.length).toBeGreaterThan(0);
      expect(result.passed).toBe(true);
      expect(result.failure).toBeUndefined();
    });
  }

  it('S-LOGIC sandbox starter validates and simulates cleanly', () => {
    const starter = referenceCircuit('S-LOGIC');
    expect(validateCircuit(starter, lib)).toEqual([]);
    const sim = simulate(starter, { A: 1, B: 0, BusA: 0b0101 }, lib);
    expect(sim.values.Y).toBe(1);
    expect(sim.values.BusY).toBe(0b1010);
  });
});

describe('Negative Tests: Empty, Broken, Disallowed & Tampered Circuits MUST Fail judge()', () => {
  const lib = teachingLibrary();

  for (const levelId of ALL_MILESTONE_IDS) {
    it(`${levelId} empty starter circuit FAILS judge()`, () => {
      const empty = createCircuit(levelId);
      const result = judge(empty, lib);
      expect(result.passed).toBe(false);
    });
  }

  it('L01 direct wire A -> Y (missing inversion) FAILS judge()', () => {
    const broken = connect(createCircuit('L01'), 'A', 'out', 'Y', 'in', lib);
    const result = judge(broken, lib);
    expect(result.passed).toBe(false);
    expect(result.failure).toBeDefined();
  });

  it('L01 rejects disallowed NOT gate in validateCircuit()', () => {
    const empty = createCircuit('L01');
    expect(() => addGate(empty, 'NOT', { x: 240, y: 180 }, 'g-not', lib, 1)).toThrow(/不允许使用/);
  });

  it('L09 rejects built-in RAM primitive (must build 4-cell RAM from gates/DFF)', () => {
    const empty = createCircuit('L09');
    expect(() => addGate(empty, 'RAM', { x: 300, y: 180 }, 'g-ram', lib, 8)).toThrow(/不允许使用/);
  });

  it('rejects combinational feedback cycles (enforces DFF edge clocking)', () => {
    let c = createCircuit('L01');
    c = addGate(c, 'NAND', { x: 240, y: 160 }, 'g1', lib, 1);
    c = connect(c, 'A', 'out', 'g1', 'a', lib);
    expect(() => connect(c, 'g1', 'out', 'g1', 'b', lib)).toThrow(/反馈回路/);
  });

  it('L05 with V mistakenly wired to Carry FAILS judge()', () => {
    const ref = referenceCircuit('L05');
    const carryWire = ref.wires.find((w) => w.target === 'Carry')!;
    const vWire = ref.wires.find((w) => w.target === 'V')!;
    const broken: Circuit = {
      ...ref,
      wires: [
        ...ref.wires.filter((w) => w.id !== vWire.id),
        {
          id: 'w-wrong-v',
          source: carryWire.source,
          sourceHandle: carryWire.sourceHandle,
          target: 'V',
          targetHandle: 'in',
        },
      ],
    };
    const result = judge(broken, lib);
    expect(result.passed).toBe(false);
    expect(result.failure?.mismatches).toContain('V');
  });

  it('L10 with V wired to C FAILS judge()', () => {
    const ref = referenceCircuit('L10');
    const cWire = ref.wires.find((w) => w.target === 'C')!;
    const vWire = ref.wires.find((w) => w.target === 'V')!;
    const broken: Circuit = {
      ...ref,
      wires: [
        ...ref.wires.filter((w) => w.id !== vWire.id),
        {
          id: 'w-wrong-alu-v',
          source: cWire.source,
          sourceHandle: cWire.sourceHandle,
          target: 'V',
          targetHandle: 'in',
        },
      ],
    };
    const result = judge(broken, lib);
    expect(result.passed).toBe(false);
    expect(result.failure?.mismatches).toContain('V');
  });

  it('L14 with wrong assembly (forgetting RAM[242] backup) FAILS real gate-level judge()', () => {
    const cpu = programmingMachine('L14');
    const badAsm = `LOAD 240
MOVI B, 1
loop: OUT
JZ done
SUB
JMP loop
done: HLT`;
    const words = assemble(badAsm).words;
    const loaded: Circuit = {
      ...cpu,
      nodes: cpu.nodes.map((n) => (n.id === 'program' ? { ...n, words, programSource: badAsm } : n)),
    };
    const result = judge(loaded, lib);
    expect(result.passed).toBe(false);
    expect(result.failure?.program?.reason).toMatch(/RAM\[242\]/);
  });

  it('L14 with infinite loop hits cycle budget and FAILS judge()', () => {
    const cpu = programmingMachine('L14');
    const loopAsm = `loop: JMP loop`;
    const words = assemble(loopAsm).words;
    const loaded: Circuit = {
      ...cpu,
      nodes: cpu.nodes.map((n) => (n.id === 'program' ? { ...n, words } : n)),
    };
    const result = judge(loaded, lib);
    expect(result.passed).toBe(false);
    expect(result.failure?.program?.reason).toMatch(/周期预算/);
  });

  it('L14 rejects tampered fixed gate-level CPU graph', () => {
    const tampered = referenceCircuit('L14');
    tampered.wires = tampered.wires.slice(1);
    const result = judge(tampered, lib);
    expect(result.passed).toBe(false);
    expect(result.error).toMatch(/固定门级 CPU 电路被修改/);
  });
});

describe('Carry vs Signed Overflow V Explicit Verification (L05 & L10)', () => {
  const lib = teachingLibrary();

  it('L10 8-bit ALU verifies 127+1, 255+1 (-1+1), -128+-128, and SUB overflow cases on both DigitalJS and compiled evaluator', () => {
    const ref = referenceCircuit('L10');
    const compiled = compileCombinational(ref, lib)!;

    const cases = [
      // 127 + 1 = 128 (-128 signed): Signed overflow V=1, Unsigned carry C=0
      { inputs: { A: 127, B: 1, Op: 0 }, expected: { Y: 128, Z: 0, C: 0, N: 1, V: 1 } },
      // 255 + 1 (-1 + 1 = 0): Unsigned carry C=1, Signed overflow V=0, Zero Z=1
      { inputs: { A: 255, B: 1, Op: 0 }, expected: { Y: 0, Z: 1, C: 1, N: 0, V: 0 } },
      // -128 + -128 (128 + 128 = 256 -> 0): Both C=1 and V=1, Zero Z=1
      { inputs: { A: 128, B: 128, Op: 0 }, expected: { Y: 0, Z: 1, C: 1, N: 0, V: 1 } },
      // 0 - 1 = 255 (-1 signed): Borrow C=1, Signed overflow V=0, Negative N=1
      { inputs: { A: 0, B: 1, Op: 1 }, expected: { Y: 255, Z: 0, C: 1, N: 1, V: 0 } },
      // -128 - 1 = 127 (+127): No unsigned borrow C=0, Signed overflow V=1
      { inputs: { A: 128, B: 1, Op: 1 }, expected: { Y: 127, Z: 0, C: 0, N: 0, V: 1 } },
      // 127 - (-1) = 128 (-128): Borrow C=1, Signed overflow V=1
      { inputs: { A: 127, B: 255, Op: 1 }, expected: { Y: 128, Z: 0, C: 1, N: 1, V: 1 } },
      // Logic AND & XOR always force C=0, V=0 while updating Z and N
      { inputs: { A: 0x80, B: 0x80, Op: 2 }, expected: { Y: 0x80, Z: 0, C: 0, N: 1, V: 0 } },
      { inputs: { A: 0xff, B: 0xff, Op: 3 }, expected: { Y: 0, Z: 1, C: 0, N: 0, V: 0 } },
    ];

    for (const { inputs, expected } of cases) {
      const fastOut = compiled(inputs);
      const djsSim = simulate(ref, inputs, lib);
      const djsOut = {
        Y: djsSim.values.Y,
        Z: djsSim.values.Z,
        C: djsSim.values.C,
        N: djsSim.values.N,
        V: djsSim.values.V,
      };
      expect(fastOut).toEqual(expected);
      expect(djsOut).toEqual(expected);
    }
  });

  it('L05 4-bit Two-Complement Subtractor verifies all 4 (Carry, V) quadrants on both evaluators', () => {
    const ref = referenceCircuit('L05');
    const compiled = compileCombinational(ref, lib)!;

    const cases = [
      // 0 - 1 = -1 (15): Carry=0 (borrow), V=0 (no signed overflow)
      { inputs: { A: 0, B: 1 }, expected: { Diff: 15, Carry: 0, V: 0 } },
      // 7 - (-1) = +8 -> 1000 (-8): Carry=0, V=1
      { inputs: { A: 7, B: 15 }, expected: { Diff: 8, Carry: 0, V: 1 } },
      // (-1) - (-1) = 0: Carry=1, V=0
      { inputs: { A: 15, B: 15 }, expected: { Diff: 0, Carry: 1, V: 0 } },
      // (-8) - 1 = -9 -> 0111 (+7): Carry=1, V=1
      { inputs: { A: 8, B: 1 }, expected: { Diff: 7, Carry: 1, V: 1 } },
      // 0 - (-8) = +8 -> 1000 (-8): Carry=0, V=1
      { inputs: { A: 0, B: 8 }, expected: { Diff: 8, Carry: 0, V: 1 } },
    ];

    for (const { inputs, expected } of cases) {
      expect(compiled(inputs)).toEqual(expected);
      const djs = simulate(ref, inputs, lib);
      expect({ Diff: djs.values.Diff, Carry: djs.values.Carry, V: djs.values.V }).toEqual(expected);
    }
  });
});

describe('DigitalJS vs Compiled Evaluator Equivalence (Combinational, Sequential & Unknown X Signals)', () => {
  const lib = teachingLibrary();

  it('matches DigitalJS identically on combinational unknown X propagation (partial bus & dominating zeros/ones)', () => {
    // Build a circuit in S-LOGIC with intentionally unconnected inputs to generate real 'X' signals
    let c = createCircuit('S-LOGIC');
    c = addGate(c, 'AND', { x: 260, y: 80 }, 'g-and', lib, 1);
    c = addGate(c, 'OR', { x: 260, y: 180 }, 'g-or', lib, 1);
    c = addGate(c, 'XOR', { x: 260, y: 280 }, 'g-xor', lib, 1);
    c = addGate(c, 'JOIN', { x: 420, y: 200 }, 'g-join', lib, 4);
    // Connect only 'a' of AND/OR/XOR to A; leave 'b' undriven (X)!
    c = connect(c, 'A', 'out', 'g-and', 'a', lib);
    c = connect(c, 'A', 'out', 'g-or', 'a', lib);
    c = connect(c, 'A', 'out', 'g-xor', 'a', lib);
    // Feed Y from g-and, and BusY from JOIN(g-and, g-or, g-xor, B)
    c = connect(c, 'g-and', 'out', 'Y', 'in', lib);
    c = connect(c, 'g-and', 'out', 'g-join', 'in0', lib);
    c = connect(c, 'g-or', 'out', 'g-join', 'in1', lib);
    c = connect(c, 'g-xor', 'out', 'g-join', 'in2', lib);
    c = connect(c, 'B', 'out', 'g-join', 'in3', lib);
    c = connect(c, 'g-join', 'out', 'BusY', 'in', lib);

    const fast = compileCombinational(c, lib)!;
    for (const A of [0, 1]) {
      for (const B of [0, 1]) {
        const inputs = { A, B, BusA: 0 };
        const fastOut = fast(inputs);
        const djsSim = simulate(c, inputs, lib);
        const djsOut = { Y: djsSim.values.Y, BusY: djsSim.values.BusY };
        expect(fastOut).toEqual(djsOut);
      }
    }
    // Verify dominating 0 on AND(0, X) = 0 and unknown on AND(1, X) = 'X'
    expect(fast({ A: 0, B: 1, BusA: 0 }).Y).toBe(0);
    expect(fast({ A: 1, B: 0, BusA: 0 }).Y).toBe('X');
    // Partial bus unknown string: A=0, B=1 -> in3=1, in2=X (XOR(0,X)), in1=X (OR(0,X)), in0=0 (AND(0,X)) => '1XX0'
    expect(fast({ A: 0, B: 1, BusA: 0 }).BusY).toBe('1XX0');
    // A=1, B=0 -> in3=0, in2=X, in1=1 (OR(1,X)), in0=X (AND(1,X)) => '0X1X'
    expect(fast({ A: 1, B: 0, BusA: 0 }).BusY).toBe('0X1X');
  });

  it('matches DigitalJS identically on DFF unknown reset (X rst merging data with 0)', () => {
    let c = createCircuit('S-LOGIC');
    c = addGate(c, 'DFF', { x: 300, y: 180 }, 'dff-x', lib, 4);
    c = connect(c, 'BusA', 'out', 'dff-x', 'd', lib);
    // Leave dff-x.rst unconnected => 'X'!
    c = connect(c, 'dff-x', 'q', 'BusY', 'in', lib);

    const seq = compileSequential(c, lib);
    const steps = [
      { inputs: { A: 0, B: 0, BusA: 0b1010 }, tick: false },
      { inputs: { A: 0, B: 0, BusA: 0b1010 }, tick: true },
      { inputs: { A: 0, B: 0, BusA: 0b0101 }, tick: true },
    ];
    const djs = replaySequence(c, lib, steps);

    const compiledTrace = steps.map((s) => seq.step(s.inputs, s.tick));
    expect(compiledTrace.map((o) => o.BusY)).toEqual(djs.trace!.map((f) => f.outputs.BusY));
    // With rst=X and d=1010, merging 1010 with 0000 yields X0X0
    expect(compiledTrace[1].BusY).toBe('X0X0');
    expect(compiledTrace[2].BusY).toBe('0X0X');
  });

  it('matches DigitalJS identically across multi-cycle L09 RAM and L13 8-bit CPU execution', () => {
    for (const levelId of ['L08', 'L09', 'L12', 'L13'] as const) {
      const ref = referenceCircuit(levelId);
      const scenario = testSequences(levelId)[0];
      const prefix = scenario.steps.slice(0, 24);
      const djs = replaySequence(ref, lib, prefix, scenario.program);

      const programmed =
        scenario.program !== undefined
          ? {
              ...ref,
              nodes: ref.nodes.map((n) =>
                n.id === 'program' ? { ...n, words: [...scenario.program!] } : n
              ),
            }
          : ref;
      const seq = compileSequential(programmed, lib);
      const outPorts = getLogicLevel(levelId).outputPorts.map((p) => p.id);

      prefix.forEach((step, idx) => {
        const fastOut = seq.step(step.inputs, step.tick);
        const djsOut = djs.trace![idx].outputs;
        for (const portId of outPorts) {
          expect(fastOut[portId]).toBe(djsOut[portId]);
        }
      });
    }
  });
});

describe('P1 Persistent Diagnostics: Bit-Width Mismatch Recording & Unconnected Port Detection', () => {
  const lib = teachingLibrary();

  it('records structured bit-width mismatch rejections (sourceBits vs targetBits)', () => {
    const l04 = createCircuit('L04');
    // A is 4-bit, Cout is 1-bit => mismatch!
    const attempt = attemptConnection(l04, 'A', 'out', 'Cout', 'in', lib);
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) {
      expect(attempt.bitWidthRejection).toBeDefined();
      expect(attempt.bitWidthRejection?.sourceBits).toBe(4);
      expect(attempt.bitWidthRejection?.targetBits).toBe(1);
      expect(attempt.bitWidthRejection?.sourceNodeId).toBe('A');
      expect(attempt.bitWidthRejection?.targetNodeId).toBe('Cout');

      const history = recordBitWidthRejection([], attempt.bitWidthRejection!);
      const diag = analyzeCircuitDiagnostics(l04, lib, history);
      expect(diag.rejectedConnections).toHaveLength(1);
      expect(diag.rejectedConnections[0].sourceBits).toBe(4);
      expect(diag.rejectedConnections[0].targetBits).toBe(1);
    }
  });

  it('lists every unconnected input port and updates accurately as wires are added', () => {
    let c = createCircuit('L01');
    // Initially Y.in is unconnected
    expect(findUnconnectedInputPorts(c, lib).map((u) => `${u.nodeId}:${u.portId}`)).toEqual([
      'Y:in',
    ]);

    c = addGate(c, 'NAND', { x: 240, y: 180 }, 'n1', lib, 1);
    c = setNodeAlias(c, 'n1', 'INV_GATE', lib);
    expect(findUnconnectedInputPorts(c, lib).map((u) => `${u.nodeId}:${u.portId}`)).toEqual([
      'Y:in',
      'n1:a',
      'n1:b',
    ]);
    expect(findUnconnectedInputPorts(c, lib).find((u) => u.nodeId === 'n1')?.nodeLabel).toContain(
      'INV_GATE'
    );

    c = connect(c, 'A', 'out', 'n1', 'a', lib);
    c = connect(c, 'A', 'out', 'n1', 'b', lib);
    c = connect(c, 'n1', 'out', 'Y', 'in', lib);
    expect(findUnconnectedInputPorts(c, lib)).toEqual([]);
  });
});

describe('Assembler, Component Packaging, ELK Auto-Layout & Worker Lifecycle Helpers', () => {
  const lib = teachingLibrary();

  it('assembles and disassembles L14 reference program and reports line-numbered syntax errors', () => {
    const assembled = assemble(L14_REFERENCE_ASSEMBLY);
    expect(assembled.words.length).toBe(8);
    expect(assembled.labels).toEqual({ loop: 3, done: 7 });
    const text = disassemble(assembled.words);
    expect(assemble(text).words).toEqual(assembled.words);

    expect(() => assemble('MOVI C, 5')).toThrow(/第 1 行/);
    expect(() => assemble('NOP\nJMP missing_label')).toThrow(/第 2 行.*未知标签/);
    expect(() => assemble('LOAD 300')).toThrow(/第 1 行.*超出 0–255/);
  });

  it('encapsulating and expanding a subcircuit preserves exact gate-level judge results', () => {
    const l02 = referenceCircuit('L02');
    const internalIds = l02.nodes.filter((n) => n.type !== 'INPUT' && n.type !== 'OUTPUT').map((n) => n.id);
    const packaged = encapsulateSelection(l02, internalIds, 'CustomBoolBlock', lib);
    expect(judge(packaged.circuit, packaged.library).passed).toBe(true);

    const compInstance = packaged.circuit.nodes.find((n) => n.type === 'COMPONENT')!;
    const expanded = expandComponent(packaged.circuit, compInstance.id, packaged.library);
    expect(judge(expanded, packaged.library).passed).toBe(true);
  });

  it('ELK auto-layout computes finite non-NaN positions preserving topology', async () => {
    const ref = referenceCircuit('L05');
    const arranged = await autoLayoutCircuit(ref, lib);
    expect(arranged.nodes.length).toBe(ref.nodes.length);
    expect(arranged.wires).toEqual(ref.wires);
    for (const node of arranged.nodes) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
    expect(judge(arranged, lib).passed).toBe(true);
  });

  it('supports all 5 explicit Worker lifecycle states (idle/loading/compiling/judging/error)', () => {
    const states: WorkerStatus[] = ['loading', 'compiling', 'judging', 'idle', 'error'];
    for (const status of states) {
      const health = createWorkerHealth(
        status,
        `state=${status}`,
        status === 'error' ? 'Worker crashed' : undefined
      );
      expect(health.status).toBe(status);
      if (status === 'error') expect(health.lastError).toBe('Worker crashed');
    }
  });
});

describe('Topological Auto-Solve Plan Builder (All 14 Graded Lessons L01..L14)', () => {
  for (const levelId of ALL_MILESTONE_IDS) {
    it(`${levelId} generates monotonic topological steps with valid intermediate snapshots and passes real judge()`, () => {
      const plan = buildLogicAutoSolvePlan(levelId);
      expect(plan.levelId).toBe(levelId);
      expect(plan.steps.length).toBeGreaterThanOrEqual(4);
      // Human-readable 1x teaching pacing: slow & deliberate (~6.0s-11.5s at 1x)
      expect(plan.totalDurationMs).toBeGreaterThanOrEqual(5500);
      expect(plan.totalDurationMs).toBeLessThanOrEqual(11500);

      let prevNodeIds = new Set<string>();
      let prevWireIds = new Set<string>();

      for (let i = 0; i < plan.steps.length; i += 1) {
        const step = plan.steps[i];
        expect(step.label.trim().length).toBeGreaterThan(0);
        expect(step.durationMs).toBeGreaterThan(0);

        const curNodeIds = new Set(step.circuit.nodes.map((n) => n.id));
        const curWireIds = new Set(step.circuit.wires.map((w) => w.id));

        // Monotonic growth: never drop previously placed nodes or wires
        if (i > 0) {
          expect(step.circuit.nodes.length).toBeGreaterThanOrEqual(plan.steps[i - 1].circuit.nodes.length);
          expect(step.circuit.wires.length).toBeGreaterThanOrEqual(plan.steps[i - 1].circuit.wires.length);
          for (const id of prevNodeIds) {
            expect(curNodeIds.has(id)).toBe(true);
          }
          for (const id of prevWireIds) {
            expect(curWireIds.has(id)).toBe(true);
          }
        }

        // Every node has finite coordinates
        for (const node of step.circuit.nodes) {
          expect(Number.isFinite(node.position.x)).toBe(true);
          expect(Number.isFinite(node.position.y)).toBe(true);
        }

        // Zero dangling endpoints: NO wire may reference an unplaced node!
        for (const wire of step.circuit.wires) {
          expect(curNodeIds.has(wire.source)).toBe(true);
          expect(curNodeIds.has(wire.target)).toBe(true);
        }

        // Appearing highlights match newly added nodes/wires
        if (step.kind === 'place_nodes') {
          expect(step.appearingNodeIds.length).toBeGreaterThanOrEqual(1);
          expect(step.appearingNodeIds.length).toBeLessThanOrEqual(3);
          expect(step.circuit.nodes.length).toBe(prevNodeIds.size + step.appearingNodeIds.length);
          for (const id of step.appearingNodeIds) {
            expect(curNodeIds.has(id)).toBe(true);
            expect(prevNodeIds.has(id)).toBe(false);
          }
        }
        if (step.kind === 'connect_wires') {
          expect(step.appearingWireIds.length).toBeGreaterThanOrEqual(1);
          expect(step.circuit.wires.length).toBe(prevWireIds.size + step.appearingWireIds.length);
          for (const id of step.appearingWireIds) {
            expect(curWireIds.has(id)).toBe(true);
            expect(prevWireIds.has(id)).toBe(false);
          }
        }

        // Every intermediate circuit snapshot is structurally legal
        expect(validateCircuit(step.circuit, plan.requiredLibrary)).toEqual([]);

        prevNodeIds = curNodeIds;
        prevWireIds = curWireIds;
      }

      if (levelId === 'L14') {
        expect(plan.mode).toBe('program');
        expect(plan.steps.map((s) => s.kind)).toEqual([
          'prepare',
          'stream_assembly',
          'assemble_rom',
          'preview_program',
        ]);
        const [prepStep, streamStep, assembleStep, previewStep] = plan.steps;
        expect(prepStep.durationMs).toBeGreaterThanOrEqual(450);
        expect(streamStep.durationMs).toBeGreaterThanOrEqual(4000);
        expect(assembleStep.durationMs).toBeGreaterThanOrEqual(800);
        expect(previewStep.durationMs).toBeGreaterThanOrEqual(2200);
        expect(previewStep.previewInstructionCount).toBeGreaterThanOrEqual(3);
        expect(streamStep.assemblyLines?.length).toBeGreaterThan(0);
        expect(streamStep.assemblyLines?.join('\n')).toBe(L14_REFERENCE_ASSEMBLY);
      } else {
        expect(plan.mode).toBe('circuit');
        const kinds = plan.steps.map((s) => s.kind);
        expect(kinds[0]).toBe('prepare');
        expect(plan.steps[0].durationMs).toBeGreaterThanOrEqual(450);
        expect(plan.steps[0].circuit.wires).toHaveLength(0);
        expect(kinds).toContain('place_nodes');
        expect(kinds).toContain('connect_wires');
        expect(kinds.at(-1)).toBe('preview_circuit');
        expect(plan.steps.at(-1)!.durationMs).toBeGreaterThanOrEqual(1100);
        expect(kinds.lastIndexOf('place_nodes')).toBeLessThan(kinds.indexOf('connect_wires'));

        for (const step of plan.steps) {
          if (step.kind === 'place_nodes') {
            expect(step.durationMs).toBeGreaterThanOrEqual(700);
            expect(step.durationMs).toBeLessThanOrEqual(950);
          } else if (step.kind === 'connect_wires') {
            expect(step.durationMs).toBeGreaterThanOrEqual(600);
            expect(step.durationMs).toBeLessThanOrEqual(850);
          }
        }

        // Electrically identical to canonical referenceCircuit(levelId)
        const ref = referenceCircuit(levelId);
        expect(sessionIdentityKey(plan.finalCircuit, plan.requiredLibrary)).toBe(
          sessionIdentityKey(ref, plan.requiredLibrary)
        );
      }

      // Final state produced by executing the plan passes REAL gate-level judge()!
      const finalState = applyLogicAutoSolveFinalState(levelId);
      expect(validateCircuit(finalState.circuit, finalState.library)).toEqual([]);
      const result = judge(finalState.circuit, finalState.library);
      expect(result.error).toBeUndefined();
      expect(result.rows.length).toBeGreaterThan(0);
      expect(result.passed).toBe(true);
      expect(result.failure).toBeUndefined();
    });
  }

  it('produces zero overlapping node positions on topological column layouts (L01..L10, L12)', () => {
    const columnLevels: readonly LogicLevelId[] = [
      'L01',
      'L02',
      'L03',
      'L04',
      'L05',
      'L06',
      'L07',
      'L08',
      'L09',
      'L10',
      'L12',
    ];
    for (const levelId of columnLevels) {
      const plan = buildLogicAutoSolvePlan(levelId);
      const nodes = plan.finalCircuit.nodes;
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i].position;
          const b = nodes[j].position;
          const distSq = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          expect(distSq).toBeGreaterThanOrEqual(100 * 100);
        }
      }
    }
  });
});
