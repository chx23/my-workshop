import { assemble } from '../engine/assembler.ts';
import type {
  Circuit,
  CircuitGraph,
  CircuitNode,
  ComponentDefinition,
  ComponentLibrary,
  GateType,
  LogicLevelId,
  Port,
} from '../engine/contracts.ts';
import { getLogicLevel, isProgrammingLevel, L14_REFERENCE_ASSEMBLY } from './catalog.ts';

type Pin = { node: string; port: string };
type Spec = readonly (readonly [string, number])[];

const key = (id: string) => `teaching-${id}@1`;
const makePorts = (spec: Spec): Port[] => spec.map(([id, bits]) => ({ id, label: id, bits }));

const NAMES: Record<string, string> = {
  mux1: '一位选择器',
  mux2: '两位选择器',
  mux4: '四位选择器',
  mux8: '八位选择器',
  mux16: '十六位选择器',
  fulladder: '一位全加器',
  adder4: '四位进位加法器',
  adder8: '八位进位加法器',
  increment8: '八位递增器',
  subtractor4: '四位补码减法器',
  register1: '一位使能寄存器',
  register2: '两位使能寄存器',
  register4: '四位使能寄存器',
  register8: '八位使能寄存器',
  register16: '十六位使能寄存器',
  addsub8: '八位加减器(含C/V)',
  alu8: '八位全能ALU(Z/C/N/V)',
  pc: '程序计数器(PC)',
  decode: '指令格式与合法性',
  predecode: '操作码译码器',
  phase: '三阶段时序(Phase)',
  controller: '指令控制器(CU)',
  output8: '输出端口寄存器',
  datapath: '指令数据通路',
};

/** Inspectable gate-level builder; component boundaries stay real graph interfaces. */
class Builder {
  graph: CircuitGraph = { nodes: [], wires: [] };
  count = 0;

  constructor(readonly inputs: Spec, readonly outputs: Spec) {
    for (const [type, list] of [
      ['INPUT', inputs],
      ['OUTPUT', outputs],
    ] as const) {
      list.forEach(([id, bits], index) => {
        this.graph.nodes.push({
          id,
          bits,
          type,
          label: id,
          position: { x: type === 'INPUT' ? 40 : 1480, y: 60 + index * 145 },
        });
      });
    }
  }

  pin(node: string, port = 'out'): Pin {
    return { node, port };
  }

  wire(source: Pin, target: string, targetHandle: string) {
    this.graph.wires.push({
      id: `w${this.graph.wires.length + 1}`,
      source: source.node,
      sourceHandle: source.port,
      target,
      targetHandle,
    });
  }

  node(
    type: CircuitNode['type'],
    bits = 1,
    props: Partial<CircuitNode> = {},
    requestedId?: string
  ): string {
    const index = this.count++;
    const id = requestedId ?? `g${index + 1}`;
    this.graph.nodes.push({
      id,
      type,
      bits,
      label: type,
      position: { x: 260 + (index % 5) * 230, y: 60 + Math.floor(index / 5) * 210 },
      ...props,
    });
    return id;
  }

  gate(type: GateType, a: Pin, b?: Pin, bits = 1, alias?: string): Pin {
    const id = this.node(type, bits, alias ? { alias } : {});
    this.wire(a, id, 'a');
    if (b) this.wire(b, id, 'b');
    return this.pin(id);
  }

  not(a: Pin, bits = 1) {
    return this.gate('NOT', a, undefined, bits);
  }

  and(...values: Pin[]) {
    return values.reduce((a, b) => this.gate('AND', a, b));
  }

  or(...values: Pin[]) {
    return values.reduce((a, b) => this.gate('OR', a, b));
  }

  constant(value: number, bits = 1, alias?: string) {
    return this.pin(this.node('CONST', bits, { value, ...(alias ? { alias } : {}) }));
  }

  split(a: Pin, bits: number, alias?: string): Pin[] {
    const id = this.node('SPLIT', bits, alias ? { alias } : {});
    this.wire(a, id, 'in');
    return Array.from({ length: bits }, (_, i) => this.pin(id, `out${i}`));
  }

  join(values: Pin[], alias?: string) {
    const id = this.node('JOIN', values.length, alias ? { alias } : {});
    values.forEach((v, i) => this.wire(v, id, `in${i}`));
    return this.pin(id);
  }

  output(a: Pin, id: string) {
    this.wire(a, id, 'in');
  }

  component(
    id: string,
    inputs: Record<string, Pin>,
    requestedId?: string,
    alias?: string
  ): (port: string) => Pin {
    const node = this.node(
      'COMPONENT',
      1,
      { componentKey: key(id), label: NAMES[id] ?? id, ...(alias ? { alias } : {}) },
      requestedId
    );
    Object.entries(inputs).forEach(([port, value]) => this.wire(value, node, port));
    return (port) => this.pin(node, port);
  }

  mux(a: Pin, c: Pin, select: Pin, bits = 1, alias?: string) {
    return this.component(`mux${bits}`, { A: a, B: c, S: select }, undefined, alias)('Y');
  }

  reg(data: Pin, enable: Pin, reset: Pin, bits: number, requestedId?: string, alias?: string) {
    return this.component(
      `register${bits}`,
      { D: data, E: enable, R: reset },
      requestedId,
      alias
    )('Q');
  }

  dff(bits: number, reset: Pin, requestedId?: string, alias?: string) {
    const id = this.node('DFF', bits, alias ? { alias } : {}, requestedId);
    this.wire(reset, id, 'rst');
    return { id, q: this.pin(id, 'q') };
  }

  equal(bits: Pin[], value: number): Pin {
    return this.and(...bits.map((bit, i) => (value & (1 << i) ? bit : this.not(bit))));
  }

  zero(a: Pin, bits: number): Pin {
    return this.not(this.or(...this.split(a, bits)));
  }
}

function makeDefinition(id: string, sourceLevel: LogicLevelId, b: Builder): ComponentDefinition {
  return {
    id: `teaching-${id}`,
    version: 1,
    name: NAMES[id] ?? id,
    sourceLevel,
    inputs: makePorts(b.inputs),
    outputs: makePorts(b.outputs),
    graph: b.graph,
    dependencies: [
      ...new Set(b.graph.nodes.filter((n) => n.type === 'COMPONENT').map((n) => n.componentKey!)),
    ].sort(),
  };
}

function buildTeachingLibrary(): ComponentLibrary {
  const library: ComponentLibrary = {};
  const add = (id: string, sourceLevel: LogicLevelId, b: Builder) => {
    library[key(id)] = makeDefinition(id, sourceLevel, b);
  };

  // MUX (1, 2, 4, 8, 16) + Enabled Register (1, 2, 4, 8, 16)
  for (const bits of [1, 2, 4, 8, 16] as const) {
    const b = new Builder(
      [
        ['A', bits],
        ['B', bits],
        ['S', 1],
      ],
      [['Y', bits]]
    );
    const s = bits === 1 ? b.pin('S') : b.join(Array<Pin>(bits).fill(b.pin('S')));
    b.output(
      b.gate('OR', b.gate('AND', b.pin('A'), b.not(s, bits), bits), b.gate('AND', b.pin('B'), s, bits), bits),
      'Y'
    );
    add(`mux${bits}`, bits <= 4 ? 'L03' : 'L07', b);

    const r = new Builder(
      [
        ['D', bits],
        ['E', 1],
        ['R', 1],
      ],
      [['Q', bits]]
    );
    const d = r.dff(bits, r.pin('R'));
    r.wire(r.mux(d.q, r.pin('D'), r.pin('E'), bits), d.id, 'd');
    r.output(d.q, 'Q');
    add(`register${bits}`, bits === 1 ? 'L06' : bits <= 8 ? 'L07' : 'L11', r);
  }

  // 1-bit FullAdder (L04)
  {
    const b = new Builder(
      [
        ['A', 1],
        ['B', 1],
        ['Cin', 1],
      ],
      [
        ['Sum', 1],
        ['Cout', 1],
      ]
    );
    const xorAB = b.gate('XOR', b.pin('A'), b.pin('B'));
    b.output(b.gate('XOR', xorAB, b.pin('Cin')), 'Sum');
    b.output(b.or(b.and(b.pin('A'), b.pin('B')), b.and(xorAB, b.pin('Cin'))), 'Cout');
    add('fulladder', 'L04', b);
  }

  // 4-bit Ripple Adder (L04)
  {
    const b = new Builder(
      [
        ['A', 4],
        ['B', 4],
        ['Cin', 1],
      ],
      [
        ['Sum', 4],
        ['Cout', 1],
      ]
    );
    const aBits = b.split(b.pin('A'), 4, 'SplitA');
    const bBits = b.split(b.pin('B'), 4, 'SplitB');
    const sums: Pin[] = [];
    let carry = b.pin('Cin');
    for (let i = 0; i < 4; i += 1) {
      const fa = b.component('fulladder', { A: aBits[i], B: bBits[i], Cin: carry }, undefined, `FA[${i}]`);
      sums.push(fa('Sum'));
      carry = fa('Cout');
    }
    b.output(b.join(sums, 'JoinSum'), 'Sum');
    b.output(carry, 'Cout');
    add('adder4', 'L04', b);
  }

  // 4-bit Two's-Complement Subtractor with Carry and Signed Overflow V (L05)
  {
    const b = new Builder(
      [
        ['A', 4],
        ['B', 4],
      ],
      [
        ['Diff', 4],
        ['Carry', 1],
        ['V', 1],
      ]
    );
    const bInv = b.not(b.pin('B'), 4);
    const add4 = b.component('adder4', { A: b.pin('A'), B: bInv, Cin: b.constant(1, 1, 'Cin=1') });
    const diff = add4('Sum');
    const aBits = b.split(b.pin('A'), 4);
    const bInvBits = b.split(bInv, 4);
    const dBits = b.split(diff, 4);
    const v = b.and(b.gate('XNOR', aBits[3], bInvBits[3]), b.gate('XOR', aBits[3], dBits[3]));
    b.output(diff, 'Diff');
    b.output(add4('Cout'), 'Carry');
    b.output(v, 'V');
    add('subtractor4', 'L05', b);
  }

  // 8-bit Ripple Adder & 8-bit Incrementer
  {
    const b = new Builder(
      [
        ['A', 8],
        ['B', 8],
        ['Cin', 1],
      ],
      [
        ['Y', 8],
        ['Cout', 1],
      ]
    );
    const a = b.split(b.pin('A'), 8);
    const v = b.split(b.pin('B'), 8);
    const sums: Pin[] = [];
    let carry = b.pin('Cin');
    for (let i = 0; i < 8; i += 1) {
      const xor = b.gate('XOR', a[i], v[i]);
      sums.push(b.gate('XOR', xor, carry));
      carry = b.or(b.and(a[i], v[i]), b.and(xor, carry));
    }
    b.output(b.join(sums), 'Y');
    b.output(carry, 'Cout');
    add('adder8', 'L10', b);

    const inc = new Builder([['A', 8]], [['Y', 8]]);
    const aBits = inc.split(inc.pin('A'), 8);
    const out: Pin[] = [];
    let c = inc.constant(1);
    aBits.forEach((bit, i) => {
      out.push(inc.gate('XOR', bit, c));
      if (i < 7) c = inc.and(bit, c);
    });
    inc.output(inc.join(out), 'Y');
    add('increment8', 'L11', inc);
  }

  // 8-bit Add/Sub with unified C (carry on ADD, borrow on SUB) and signed overflow V
  {
    const b = new Builder(
      [
        ['A', 8],
        ['B', 8],
        ['Sub', 1],
      ],
      [
        ['Y', 8],
        ['C', 1],
        ['V', 1],
      ]
    );
    const bEff = b.gate('XOR', b.pin('B'), b.join(Array<Pin>(8).fill(b.pin('Sub'))), 8);
    const sum = b.component('adder8', { A: b.pin('A'), B: bEff, Cin: b.pin('Sub') });
    const y = sum('Y');
    const aBits = b.split(b.pin('A'), 8);
    const bEffBits = b.split(bEff, 8);
    const yBits = b.split(y, 8);
    // C = Cout XOR Sub => Carry on ADD (Sub=0), Borrow (NOT Cout) on SUB (Sub=1)
    const cFlag = b.gate('XOR', sum('Cout'), b.pin('Sub'));
    // V = (A7 == Beff7) && (Y7 != A7)
    const vFlag = b.and(b.gate('XNOR', aBits[7], bEffBits[7]), b.gate('XOR', aBits[7], yBits[7]));
    b.output(y, 'Y');
    b.output(cFlag, 'C');
    b.output(vFlag, 'V');
    add('addsub8', 'L10', b);
  }

  // 8-bit Full ALU (ADD/SUB/AND/XOR + Z, C, N, V) (L10)
  {
    const b = new Builder(
      [
        ['A', 8],
        ['B', 8],
        ['Op', 2],
      ],
      [
        ['Y', 8],
        ['Z', 1],
        ['C', 1],
        ['N', 1],
        ['V', 1],
      ]
    );
    const op = b.split(b.pin('Op'), 2);
    const arith = b.component('addsub8', { A: b.pin('A'), B: b.pin('B'), Sub: op[0] });
    const logic = b.mux(
      b.gate('AND', b.pin('A'), b.pin('B'), 8),
      b.gate('XOR', b.pin('A'), b.pin('B'), 8),
      op[0],
      8
    );
    const y = b.mux(arith('Y'), logic, op[1], 8);
    const yBits = b.split(y, 8);
    const isArith = b.not(op[1]);
    b.output(y, 'Y');
    b.output(b.zero(y, 8), 'Z');
    b.output(b.and(arith('C'), isArith), 'C');
    b.output(yBits[7], 'N');
    b.output(b.and(arith('V'), isArith), 'V');
    add('alu8', 'L10', b);
  }

  // Program Counter (L11)
  {
    const p = new Builder(
      [
        ['E', 1],
        ['Jump', 1],
        ['Target', 8],
        ['R', 1],
      ],
      [['PC', 8]]
    );
    const cell = p.dff(8, p.pin('R'));
    const increment = p.component('increment8', { A: cell.q })('Y');
    p.wire(p.mux(cell.q, p.mux(increment, p.pin('Target'), p.pin('Jump'), 8), p.pin('E'), 8), cell.id, 'd');
    p.output(cell.q, 'PC');
    add('pc', 'L11', p);
  }

  // Decode + Predecode (L12)
  {
    const b = new Builder(
      [['Instruction', 16]],
      [
        ['Opcode', 4],
        ['Param', 4],
        ['Imm', 8],
        ['Valid', 1],
      ]
    );
    const bits = b.split(b.pin('Instruction'), 16);
    const opcode = bits.slice(12);
    const param = bits.slice(8, 12);
    const imm = bits.slice(0, 8);
    b.output(b.join(opcode), 'Opcode');
    b.output(b.join(param), 'Param');
    b.output(b.join(imm), 'Imm');
    const op = Array.from({ length: 10 }, (_, n) => b.equal(opcode, n));
    const p0 = b.equal(param, 0);
    const p1 = b.equal(param, 1);
    const imm0 = b.not(b.or(...imm));
    const noImmediate = b.and(b.or(op[0], op[2], op[3], op[8], op[9]), p0, imm0);
    const address = b.and(b.or(op[4], op[5], op[6], op[7]), p0);
    b.output(b.or(noImmediate, address, b.and(op[1], b.or(p0, p1))), 'Valid');
    add('decode', 'L12', b);

    const pre = new Builder(
      [['Instruction', 16]],
      [
        ['Imm', 8],
        ['SelectB', 1],
        ['Valid', 1],
        ...Array.from({ length: 10 }, (_, i): [string, number] => [`Op${i}`, 1]),
      ]
    );
    const decoded = pre.component('decode', { Instruction: pre.pin('Instruction') });
    const codes = pre.split(decoded('Opcode'), 4);
    const paramBits = pre.split(decoded('Param'), 4);
    pre.output(decoded('Imm'), 'Imm');
    pre.output(paramBits[0], 'SelectB');
    pre.output(decoded('Valid'), 'Valid');
    Array.from({ length: 10 }, (_, i) => pre.output(pre.equal(codes, i), `Op${i}`));
    add('predecode', 'L12', pre);
  }

  // Three-Phase Timing State Machine (L12)
  {
    const b = new Builder(
      [
        ['E', 1],
        ['Stop', 1],
        ['R', 1],
      ],
      [
        ['Phase', 2],
        ['Execute', 1],
      ]
    );
    const cell = b.dff(2, b.pin('R'));
    const q = b.split(cell.q, 2);
    const next = b.join([b.not(b.or(q[0], q[1])), b.and(q[0], b.not(q[1]))]);
    b.wire(b.mux(cell.q, next, b.and(b.pin('E'), b.not(b.pin('Stop'))), 2), cell.id, 'd');
    b.output(cell.q, 'Phase');
    b.output(b.and(q[1], b.not(q[0])), 'Execute');
    add('phase', 'L12', b);
  }

  // Instruction Controller (CU) (L12)
  {
    const b = new Builder(
      [
        ['Instruction', 16],
        ['Z', 1],
        ['Phase', 2],
      ],
      [
        ['WA', 1],
        ['WB', 1],
        ['ALUOp', 2],
        ['MemWrite', 1],
        ['MemRead', 1],
        ['Jump', 1],
        ['OutWrite', 1],
        ['Halt', 1],
        ['Invalid', 1],
      ]
    );
    const d = b.component('predecode', { Instruction: b.pin('Instruction') });
    const execute = b.equal(b.split(b.pin('Phase'), 2), 2);
    const active = b.and(execute, d('Valid'));
    const op = (i: number) => d(`Op${i}`);
    const controls: Record<string, Pin> = {
      WA: b.or(b.and(op(1), b.not(d('SelectB'))), op(2), op(3), op(4)),
      WB: b.and(op(1), d('SelectB')),
      MemWrite: op(5),
      MemRead: op(4),
      Jump: b.or(op(6), b.and(op(7), b.pin('Z'))),
      OutWrite: op(8),
      Halt: op(9),
    };
    Object.entries(controls).forEach(([name, signal]) => b.output(b.and(active, signal), name));
    b.output(b.join([b.and(active, op(3)), b.constant(0)]), 'ALUOp');
    b.output(b.not(d('Valid')), 'Invalid');
    add('controller', 'L12', b);
  }

  // Output Port Register (L13)
  {
    const out = new Builder(
      [
        ['D', 8],
        ['Write', 1],
        ['R', 1],
      ],
      [['Out', 8]]
    );
    out.output(out.reg(out.pin('D'), out.pin('Write'), out.pin('R'), 8), 'Out');
    add('output8', 'L13', out);
  }

  // Complete 8-bit CPU Datapath (reusing our L10 ALU8!) (L13)
  {
    const b = new Builder(
      [
        ['Instruction', 16],
        ['Data', 8],
        ['Exec', 1],
        ['R', 1],
      ],
      [
        ['A', 8],
        ['B', 8],
        ['Z', 1],
        ['Out', 8],
        ['Halt', 1],
        ['Fault', 1],
        ['Jump', 1],
        ['Target', 8],
        ['Addr', 8],
        ['Store', 8],
        ['MemWrite', 1],
        ['MemRead', 1],
      ]
    );
    const halt = b.dff(1, b.pin('R'), 'halt-state');
    const fault = b.dff(1, b.pin('R'), 'fault-state');
    const z = b.dff(1, b.pin('R'), 'zero-state');
    const ctrl = b.component(
      'controller',
      { Instruction: b.pin('Instruction'), Z: z.q, Phase: b.constant(2, 2) },
      'controller'
    );
    const decode = b.component('decode', { Instruction: b.pin('Instruction') }, 'fields');
    const enabled = b.and(b.pin('Exec'), b.not(halt.q));
    const active = b.and(enabled, b.not(ctrl('Invalid')));
    b.wire(b.or(halt.q, b.and(enabled, b.or(ctrl('Halt'), ctrl('Invalid')))), halt.id, 'd');
    b.wire(b.or(fault.q, b.and(enabled, ctrl('Invalid'))), fault.id, 'd');
    const a = b.dff(8, b.pin('R'), 'A-state');
    const v = b.dff(8, b.pin('R'), 'B-state');
    const alu = b.component('alu8', { A: a.q, B: v.q, Op: ctrl('ALUOp') }, 'alu');
    const opcode = b.split(decode('Opcode'), 4);
    const arithmetic = b.or(b.equal(opcode, 2), b.equal(opcode, 3));
    const writeBus = b.mux(
      b.mux(decode('Imm'), alu('Y'), arithmetic, 8),
      b.pin('Data'),
      ctrl('MemRead'),
      8
    );
    const wa = b.and(active, ctrl('WA'));
    const wb = b.and(active, ctrl('WB'));
    b.wire(b.mux(a.q, writeBus, wa, 8), a.id, 'd');
    b.wire(b.mux(v.q, writeBus, wb, 8), v.id, 'd');
    b.wire(b.mux(z.q, b.zero(writeBus, 8), wa), z.id, 'd');
    const output = b.component(
      'output8',
      { D: a.q, Write: b.and(active, ctrl('OutWrite')), R: b.pin('R') },
      'output-port'
    );
    for (const [portId, sig] of Object.entries({
      A: a.q,
      B: v.q,
      Z: z.q,
      Out: output('Out'),
      Halt: halt.q,
      Fault: fault.q,
      Jump: b.and(active, ctrl('Jump')),
      Target: decode('Imm'),
      Addr: decode('Imm'),
      Store: a.q,
      MemWrite: b.and(active, ctrl('MemWrite')),
      MemRead: b.and(active, ctrl('MemRead')),
    })) {
      b.output(sig, portId);
    }
    add('datapath', 'L13', b);
  }

  return library;
}

/** Deterministic fresh copy of the teaching reusable component library. */
export function teachingLibrary(): ComponentLibrary {
  return buildTeachingLibrary();
}

function layoutCpuMachine(graph: CircuitGraph, id: LogicLevelId) {
  const places: Record<string, { x: number; y: number }> =
    id === 'L13' || id === 'L14'
      ? {
          pc: { x: 260, y: 60 },
          program: { x: 520, y: 60 },
          'instruction-register': { x: 780, y: 60 },
          controller: { x: 1040, y: 60 },
          phase: { x: 260, y: 390 },
          datapath: { x: 660, y: 390 },
          memory: { x: 1040, y: 450 },
        }
      : {
          pc: { x: 280, y: 100 },
          program: { x: 560, y: 100 },
          'instruction-register': { x: 840, y: 100 },
        };
  let input = 0;
  let output = 0;
  let glue = 0;
  for (const node of graph.nodes) {
    if (places[node.id]) {
      node.position = places[node.id];
    } else if (node.type === 'INPUT') {
      node.position = { x: 40, y: 70 + input++ * 145 };
    } else if (node.type === 'OUTPUT') {
      const idx = output++;
      node.position =
        id === 'L13' || id === 'L14'
          ? { x: 1360 + Math.floor(idx / 5) * 185, y: 60 + (idx % 5) * 140 }
          : { x: 1120, y: 100 + idx * 220 };
    } else {
      const idx = glue++;
      node.position = { x: 260 + (idx % 6) * 210, y: 800 + Math.floor(idx / 6) * 140 };
    }
  }
}

/** Builds a legal gate-level reference circuit for any milestone L01..L14 (and S-LOGIC example). */
export function referenceCircuit(levelId: LogicLevelId): Circuit {
  const level = getLogicLevel(levelId);
  const spec = (list: readonly Port[]): Spec => list.map((p) => [p.id, p.bits] as const);
  const b = new Builder(spec(level.inputPorts), spec(level.outputPorts));

  switch (levelId) {
    case 'L01': {
      // NAND(A, A) = NOT(A)
      const inv = b.gate('NAND', b.pin('A'), b.pin('A'), 1, 'NOT_via_NAND');
      b.output(inv, 'Y');
      break;
    }
    case 'L02': {
      // Pure NAND + NOT construction for AND, OR, XOR
      const a = b.pin('A');
      const bPin = b.pin('B');
      const nandAB = b.gate('NAND', a, bPin, 1, 'NAND(A,B)');
      const andOut = b.not(nandAB);
      const orOut = b.gate('NAND', b.not(a), b.not(bPin), 1, 'DeMorgan_OR');
      const left = b.gate('NAND', a, nandAB);
      const right = b.gate('NAND', bPin, nandAB);
      const xorOut = b.gate('NAND', left, right, 1, '4NAND_XOR');
      b.output(andOut, 'AND');
      b.output(orOut, 'OR');
      b.output(xorOut, 'XOR');
      break;
    }
    case 'L03': {
      // 1-bit MUX + 4-bit MUX built with SPLIT/JOIN (b0 LSB) and MUX1 reuse
      const s = b.pin('S');
      const y1 = b.component('mux1', { A: b.pin('A1'), B: b.pin('B1'), S: s }, undefined, 'MUX1')('Y');
      b.output(y1, 'Y1');
      const a4 = b.split(b.pin('A4'), 4, 'SplitA4');
      const b4 = b.split(b.pin('B4'), 4, 'SplitB4');
      const outs = Array.from({ length: 4 }, (_, i) =>
        b.component('mux1', { A: a4[i], B: b4[i], S: s }, undefined, `MUX[b${i}]`)('Y')
      );
      b.output(b.join(outs, 'JoinY4'), 'Y4');
      break;
    }
    case 'L04': {
      // 4-bit ripple carry adder built from 4 FullAdder instances
      const aBits = b.split(b.pin('A'), 4, 'SplitA');
      const bBits = b.split(b.pin('B'), 4, 'SplitB');
      const sums: Pin[] = [];
      let carry = b.pin('Cin');
      for (let i = 0; i < 4; i += 1) {
        const fa = b.component(
          'fulladder',
          { A: aBits[i], B: bBits[i], Cin: carry },
          undefined,
          `FA[${i}]`
        );
        sums.push(fa('Sum'));
        carry = fa('Cout');
      }
      b.output(b.join(sums, 'JoinSum'), 'Sum');
      b.output(carry, 'Cout');
      break;
    }
    case 'L05': {
      // 4-bit Two's-Complement Subtractor A + ~B + 1 with Carry and Signed Overflow V
      const bInv = b.not(b.pin('B'), 4);
      const adder = b.component(
        'adder4',
        { A: b.pin('A'), B: bInv, Cin: b.constant(1, 1, 'Cin=1') },
        undefined,
        'Adder4'
      );
      const diff = adder('Sum');
      const aBits = b.split(b.pin('A'), 4, 'SplitA');
      const bInvBits = b.split(bInv, 4, 'Split~B');
      const dBits = b.split(diff, 4, 'SplitDiff');
      const sameSign = b.gate('XNOR', aBits[3], bInvBits[3], 1, 'A3==~B3');
      const flipped = b.gate('XOR', aBits[3], dBits[3], 1, 'D3!=A3');
      const overflowV = b.gate('AND', sameSign, flipped, 1, 'Overflow_V');
      b.output(diff, 'Diff');
      b.output(adder('Cout'), 'Carry');
      b.output(overflowV, 'V');
      break;
    }
    case 'L06': {
      // Enabled 1-bit DFF Register with sync reset priority
      const reg = b.dff(1, b.pin('R'), 'reg-dff', 'DFF_1bit');
      b.wire(b.mux(reg.q, b.pin('D'), b.pin('E'), 1, 'HoldOrLoad'), reg.id, 'd');
      b.output(reg.q, 'Q');
      break;
    }
    case 'L07': {
      // 8-bit Enabled Register + 4-bit Up/Down Counter (mod 16)
      const reg8 = b.reg(b.pin('D'), b.pin('RegE'), b.pin('R'), 8, 'reg8', 'REG8');
      b.output(reg8, 'RegQ');

      const cnt = b.dff(4, b.pin('R'), 'cnt4-dff', 'CNT4_DFF');
      const stepDelta = b.mux(
        b.constant(1, 4, '+1'),
        b.constant(15, 4, '-1(mod16)'),
        b.pin('Down'),
        4,
        'StepDir'
      );
      const nextSum = b.component(
        'adder4',
        { A: cnt.q, B: stepDelta, Cin: b.constant(0, 1, '0') },
        undefined,
        'AddDelta'
      )('Sum');
      b.wire(b.mux(cnt.q, nextSum, b.pin('CntE'), 4, 'CntEnable'), cnt.id, 'd');
      b.output(cnt.q, 'CntQ');
      break;
    }
    case 'L08': {
      // 2-stage 4-bit pipeline
      const s1 = b.reg(b.pin('D'), b.pin('E'), b.pin('R'), 4, 'pipe-s1', 'STAGE[1]');
      const s2 = b.reg(s1, b.pin('E'), b.pin('R'), 4, 'pipe-s2', 'STAGE[2]');
      b.output(s1, 'Stage1');
      b.output(s2, 'Q');
      break;
    }
    case 'L09': {
      // 4-cell 4-bit addressable RAM built from 4 Register4 + 2-to-4 decoder + MUX tree
      const addrBits = b.split(b.pin('Addr'), 2, 'AddrBits');
      const notA0 = b.not(addrBits[0]);
      const notA1 = b.not(addrBits[1]);
      const selects = [
        b.and(notA1, notA0),
        b.and(notA1, addrBits[0]),
        b.and(addrBits[1], notA0),
        b.and(addrBits[1], addrBits[0]),
      ];
      const cells = selects.map((sel, idx) =>
        b.reg(b.pin('D'), b.and(b.pin('W'), sel), b.pin('R'), 4, `cell-${idx}`, `CELL[${idx}]`)
      );
      const lowPair = b.mux(cells[0], cells[1], addrBits[0], 4, 'Mux01');
      const highPair = b.mux(cells[2], cells[3], addrBits[0], 4, 'Mux23');
      b.output(b.mux(lowPair, highPair, addrBits[1], 4, 'MuxOut'), 'Q');
      break;
    }
    case 'L10': {
      // 8-bit Full ALU (ADD/SUB/AND/XOR + Z, C, N, V)
      const alu = b.component(
        'alu8',
        { A: b.pin('A'), B: b.pin('B'), Op: b.pin('Op') },
        'alu8-core',
        'ALU8'
      );
      b.output(alu('Y'), 'Y');
      b.output(alu('Z'), 'Z');
      b.output(alu('C'), 'C');
      b.output(alu('N'), 'N');
      b.output(alu('V'), 'V');
      break;
    }
    case 'L11': {
      // PC + fixed ROM (program) + IR
      const program = b.node(
        'ROM',
        16,
        { words: [...(level.defaultProgram ?? [])], label: 'ROM' },
        'program'
      );
      const pc = b.component(
        'pc',
        { E: b.pin('E'), Jump: b.pin('Jump'), Target: b.pin('Target'), R: b.pin('R') },
        'pc',
        'PC'
      );
      b.wire(pc('PC'), program, 'addr');
      const ir = b.reg(b.pin(program, 'q'), b.pin('E'), b.pin('R'), 16, 'instruction-register', 'IR');
      b.output(pc('PC'), 'PC');
      b.output(ir, 'IR');
      layoutCpuMachine(b.graph, 'L11');
      break;
    }
    case 'L12': {
      // Three-phase timing + Instruction Controller (CU)
      const phase = b.component(
        'phase',
        { E: b.pin('E'), Stop: b.pin('Stop'), R: b.pin('R') },
        'phase-fsm',
        'PhaseFSM'
      );
      const ctrl = b.component(
        'controller',
        { Instruction: b.pin('Instruction'), Z: b.pin('Z'), Phase: phase('Phase') },
        'cu-decode',
        'CU'
      );
      b.output(phase('Phase'), 'Phase');
      b.output(phase('Execute'), 'Execute');
      for (const outId of [
        'WA',
        'WB',
        'ALUOp',
        'MemWrite',
        'MemRead',
        'Jump',
        'OutWrite',
        'Halt',
        'Invalid',
      ]) {
        b.output(ctrl(outId), outId);
      }
      break;
    }
    case 'L13':
    case 'L14': {
      const programWords =
        levelId === 'L14' ? assemble(L14_REFERENCE_ASSEMBLY).words : [...(level.defaultProgram ?? [])];
      const program = b.node(
        'ROM',
        16,
        {
          words: programWords,
          label: 'ROM',
          ...(levelId === 'L14' ? { programSource: L14_REFERENCE_ASSEMBLY } : {}),
        },
        'program'
      );
      const phaseId = b.node(
        'COMPONENT',
        1,
        { componentKey: key('phase'), label: NAMES.phase, alias: 'Phase' },
        'phase'
      );
      const dataId = b.node(
        'COMPONENT',
        1,
        { componentKey: key('datapath'), label: NAMES.datapath, alias: 'Datapath' },
        'datapath'
      );
      const irId = b.node(
        'COMPONENT',
        1,
        { componentKey: key('register16'), label: '指令寄存器', alias: 'IR' },
        'instruction-register'
      );
      const phase = (p: string) => b.pin(phaseId, p);
      const data = (p: string) => b.pin(dataId, p);
      const ir = b.pin(irId, 'Q');

      const ctrl = b.component(
        'controller',
        { Instruction: ir, Z: data('Z'), Phase: phase('Phase') },
        'controller',
        'CU'
      );
      const haltEvent = b.or(
        data('Halt'),
        data('Fault'),
        b.and(phase('Execute'), b.or(ctrl('Halt'), ctrl('Invalid')))
      );
      b.wire(b.pin('E'), phaseId, 'E');
      b.wire(haltEvent, phaseId, 'Stop');
      b.wire(b.pin('R'), phaseId, 'R');

      const pc = b.component(
        'pc',
        {
          E: b.and(b.pin('E'), phase('Execute'), b.not(haltEvent)),
          Jump: data('Jump'),
          Target: data('Target'),
          R: b.pin('R'),
        },
        'pc',
        'PC'
      );
      b.wire(pc('PC'), program, 'addr');
      b.wire(b.pin(program, 'q'), irId, 'D');
      b.wire(b.pin('R'), irId, 'R');
      b.wire(b.and(b.pin('E'), b.equal(b.split(phase('Phase'), 2), 0), b.not(data('Halt'))), irId, 'E');

      const ram = b.node('RAM', 8, { label: 'RAM' }, 'memory');
      b.wire(data('Addr'), ram, 'addr');
      b.wire(data('Store'), ram, 'd');
      b.wire(data('MemWrite'), ram, 'we');
      b.wire(b.pin('R'), ram, 'rst');

      b.wire(ir, dataId, 'Instruction');
      b.wire(b.pin(ram, 'q'), dataId, 'Data');
      b.wire(b.and(b.pin('E'), phase('Execute')), dataId, 'Exec');
      b.wire(b.pin('R'), dataId, 'R');

      b.output(pc('PC'), 'PC');
      b.output(ir, 'IR');
      b.output(phase('Phase'), 'Phase');
      for (const name of ['A', 'B', 'Z', 'Out', 'Halt', 'Fault']) {
        b.output(data(name), name);
      }
      b.output(b.pin(ram, 'q'), 'Memory');
      layoutCpuMachine(b.graph, levelId);
      break;
    }
    case 'S-LOGIC': {
      // Friendly starter demo in sandbox: XOR on A, B -> Y, NOT on BusA -> BusY
      b.output(b.gate('XOR', b.pin('A'), b.pin('B'), 1, 'DemoXOR'), 'Y');
      b.output(b.not(b.pin('BusA'), 4), 'BusY');
      break;
    }
  }

  return { levelId, revision: 0, ...b.graph };
}

/** Fixed gate-level CPU starter for L14 (empty ROM ready for player's assembly). */
export function programmingMachine(levelId: LogicLevelId): Circuit {
  if (!isProgrammingLevel(levelId)) throw new Error('当前不是编程关卡。');
  const cpu = referenceCircuit('L13');
  return {
    ...cpu,
    levelId,
    revision: 0,
    nodes: cpu.nodes.map((node) =>
      node.id === 'program' ? { ...node, words: [], programSource: '' } : node
    ),
  };
}

/** Every canonical teaching component reachable from the fixed L14 CPU. */
export function programmingMachineLibrary(): ComponentLibrary {
  const bank = teachingLibrary();
  const needed = new Set<string>();
  const visit = (graph: CircuitGraph) => {
    for (const node of graph.nodes) {
      if (node.type === 'COMPONENT' && node.componentKey && !needed.has(node.componentKey)) {
        needed.add(node.componentKey);
        visit(bank[node.componentKey].graph);
      }
    }
  };
  visit(referenceCircuit('L13'));
  return Object.fromEntries([...needed].sort().map((k) => [k, bank[k]]));
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, stable(v)])
    );
  }
  return value;
}

function canonicalGraph(graph: CircuitGraph, ignoreProgramContents = false) {
  return {
    nodes: graph.nodes
      .map(({ position: _position, alias: _alias, ...rest }) => {
        if (ignoreProgramContents && rest.id === 'program') {
          const { words: _words, programSource: _src, ...fixed } = rest;
          return fixed;
        }
        return rest;
      })
      .sort((a, b) => a.id.localeCompare(b.id)),
    wires: [...graph.wires].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

const structurallyEqual = (a: unknown, b: unknown) =>
  JSON.stringify(stable(a)) === JSON.stringify(stable(b));

export function validateProgrammingMachine(circuit: Circuit, library: ComponentLibrary): string[] {
  if (!isProgrammingLevel(circuit.levelId)) return [];
  if (
    !structurallyEqual(
      canonicalGraph(circuit, true),
      canonicalGraph(programmingMachine(circuit.levelId), true)
    )
  ) {
    return ['编程关卡的固定门级 CPU 电路被修改。'];
  }
  for (const [compKey, canonical] of Object.entries(programmingMachineLibrary())) {
    const actual = library[compKey];
    if (!actual) return [`固定门级 CPU 组件依赖缺失：${compKey}。`];
    if (
      !structurallyEqual(
        { ...actual, graph: canonicalGraph(actual.graph) },
        { ...canonical, graph: canonicalGraph(canonical.graph) }
      )
    ) {
      return [`固定门级 CPU 组件被修改：${compKey}。`];
    }
  }
  return [];
}

/** Deterministic runtime identity ignoring layout positions and aliases, keeping topology + ROM + deps. */
export function sessionIdentityKey(
  circuit: Circuit,
  library: ComponentLibrary,
  caller?: string
): string {
  return JSON.stringify(
    stable({
      caller,
      levelId: circuit.levelId,
      graph: canonicalGraph(circuit, false),
      library: Object.fromEntries(
        Object.entries(library).map(([k, def]) => [k, { ...def, graph: canonicalGraph(def.graph) }])
      ),
    })
  );
}
