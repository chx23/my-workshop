import { describe, expect, it } from 'vitest';
import { carriedAs, fits } from '../../src/platform/relics.ts';
import type { LogicLevelId } from '../../src/worlds/logic/engine/contracts.ts';
import { nandCount } from '../../src/worlds/logic/engine/nandCount.ts';
import { createProbe } from '../../src/worlds/logic/engine/probe.ts';
import { CARDS, codeLines, insertCard, tearOut } from '../../src/worlds/logic/levels/cards.ts';
import { canReveal, createCircuitState, fullLibrary, liveSnapshot, reduceCircuit, serializeCircuitDraft, starterState, type CircuitState } from '../../src/worlds/logic/levels/circuitRuntime.ts';
import { EXPERIMENTS, referenceAnswer } from '../../src/worlds/logic/levels/experiments.ts';
import { adderRelic, gatesRelic, memoryRelic, processorRelic, readCells } from '../../src/worlds/logic/levels/keepsakes.ts';
import { trayParts } from '../../src/worlds/logic/levels/kit.ts';
import { ownCpuFrom, CPU_PINS } from '../../src/worlds/logic/levels/ownCpu.ts';
import { editorSpot } from '../../src/worlds/logic/levels/placing.ts';
import { CASES, PROGRAM_QUESTION, STARTER_SOURCE, createProgramState, gradeProgram, machineCircuit, machineLibrary, outAfterJz, programDemo, reduceProgram, serializeProgramDraft, wholeRun } from '../../src/worlds/logic/levels/programRuntime.ts';
import { solutionScript } from '../../src/worlds/logic/levels/solutions.ts';
import { buildLeads, fillPerLead, planBoard, type BoardPlan, type Lead } from '../../src/worlds/logic/scenes/lab/boardPlan.ts';
import { DEEP, MAIN, PLAIN, SMALL, TRAY, backOf, frontOf, legible, type BoardSize } from '../../src/worlds/logic/scenes/lab/layout.ts';
import { wrap } from '../../src/worlds/logic/scenes/lab/Desk.tsx';
import { MAIN_BOARD } from '../../src/worlds/logic/scenes/lab/sockets.tsx';
import { circuitCard, programCard } from '../../src/worlds/logic/scenes/lab/words.ts';
import { keepsState } from '../../src/worlds/logic/scenes/lab/useWave.ts';
import { travelFrom } from '../../src/worlds/logic/scenes/lab/timing.ts';

const boards = new Map<LogicLevelId, CircuitState>();
/** The board as the demonstration leaves it. */
function solved(id: LogicLevelId): CircuitState {
  let s = boards.get(id);
  if (!s) boards.set(id, (s = solutionScript(id).build().actions.reduce((x, a) => reduceCircuit(x, a.action), starterState(id))));
  return s;
}
const LESSONS: readonly (readonly [LogicLevelId, BoardSize])[] = [
  ['L01', SMALL], ['L02', PLAIN], ['L03', PLAIN], ['L04', PLAIN], ['L05', PLAIN], ['L06', PLAIN], ['L07', PLAIN],
  ['L08', PLAIN], ['L09', PLAIN], ['L10', DEEP], ['L11', DEEP], ['L12', DEEP], ['L13', MAIN],
];
const planOf = (s: CircuitState, size: BoardSize): BoardPlan => planBoard(s.circuit, fullLibrary(s), { width: size.width, depth: size.depth, ...(size === MAIN ? MAIN_BOARD : {}) });

describe('board plan', () => {
  it.each(LESSONS)('%s: the model circuit fits its board, and every lead joins the two pins it should', (id, size) => {
    const s = solved(id);
    const plan = planOf(s, size);
    for (const p of plan.parts) {
      expect(Math.abs(p.x) + p.w / 2, `${p.name} across`).toBeLessThanOrEqual(size.width / 2 + 0.06);
      expect(Math.abs(p.z) + p.d / 2, `${p.name} along`).toBeLessThanOrEqual(size.depth / 2);
    }
    plan.parts.forEach((a, i) => plan.parts.slice(i + 1).forEach((b) => {
      const clear = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1e-6 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - 1e-6;
      expect(clear, `${a.name} and ${b.name}`).toBe(true);
    }));
    expect(plan.leads).toHaveLength(s.circuit.wires.length);
    for (const l of plan.leads) {
      const from = plan.pins.find((p) => p.out && p.node === l.source && p.port === l.sourceHandle)!;
      const to = plan.pins.find((p) => !p.out && p.node === l.target && p.port === l.targetHandle)!;
      expect(l.corners[0]).toEqual([from.x, from.z]);
      expect(l.corners[l.corners.length - 1][0]).toBeCloseTo(to.x, 5);
      expect(l.corners[l.corners.length - 1][1]).toBeCloseTo(to.z, 5);
      for (let i = 1; i < l.corners.length; i += 1) {
        const [dx, dz] = [l.corners[i][0] - l.corners[i - 1][0], l.corners[i][1] - l.corners[i - 1][1]];
        expect(Math.min(Math.abs(dx), Math.abs(dz))).toBeLessThan(0.03);
      }
    }
  });

  it('lays no two signals along the same crossing lane', () => {
    for (const [id, size] of LESSONS) {
      const flat: { net: string; z: number; lo: number; hi: number }[] = [];
      for (const l of planOf(solved(id), size).leads) for (let i = 1; i < l.corners.length; i += 1) {
        const [[ax, az], [bx, bz]] = [l.corners[i - 1], l.corners[i]];
        if (Math.abs(az - bz) < 1e-4) flat.push({ net: l.net, z: az, lo: Math.min(ax, bx), hi: Math.max(ax, bx) });
      }
      const clash = flat.flatMap((a, i) => flat.slice(i + 1).filter((b) => a.net !== b.net && Math.abs(a.z - b.z) < 0.02 && Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 0.05).map((b) => `${id} ${a.net} ${b.net}`));
      expect(clash).toEqual([]);
    }
  });

  it('keeps the places on the main board while it is being filled', () => {
    const s = solved('L13');
    const full = planOf(s, MAIN);
    const one = planOf({ ...s, circuit: { ...s.circuit, wires: [], nodes: s.circuit.nodes.filter((n) => n.type === 'INPUT' || n.type === 'OUTPUT' || n.id === 'program') } }, MAIN);
    const [a, b] = [one, full].map((p) => p.parts.find((q) => q.node.id === 'program')!);
    expect(a.x).toBe(b.x);
    expect(Math.abs(a.z - b.z)).toBeLessThan(1);
  });

  it.each(LESSONS)('%s: leaves room to grab every pin and to pull a lead between two of them', (id, size) => {
    const plan = planOf(solved(id), size);
    for (const l of plan.leads) {
      const [a, b] = [l.corners[0], l.corners[l.corners.length - 1]];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), l.id).toBeGreaterThan(0.25);
    }
  });

  it('sizes names by distance: farther away on the bench they have to be larger', () => {
    for (const size of [SMALL, PLAIN, DEEP, MAIN]) {
      const [near, far] = [legible(size, frontOf(size)), legible(size, backOf(size))];
      expect(far).toBeGreaterThan(near * 1.3);
      expect(far).toBeLessThan(1);
    }
  });

  it('keeps every part where it is while leads are added or pulled', () => {
    const s = solved('L07');
    const bare = { ...s, circuit: { ...s.circuit, wires: [] } };
    const at = (p: BoardPlan) => p.parts.map((x) => [x.node.id, x.x, x.row]);
    expect(at(planOf(bare, PLAIN))).toEqual(at(planOf(s, PLAIN)));
  });
});

describe('lead geometry', () => {
  const lead = (id: string, bits: number, corners: Lead['corners']): Lead => ({ id, net: id, source: 'a', sourceHandle: 'o', target: 'b', targetHandle: 'i', bits, corners, length: 0 });
  it.each([false, true])('wraps each lead in outward-facing triangles and measures along it (flat: %s)', (flat) => {
    const b = buildLeads([lead('x', 1, [[0, 0], [0, 2], [1.5, 2]]), lead('y', 8, [[3, 1], [3, -1]])], flat);
    expect(b.ranges).toHaveLength(2);
    expect(b.ranges[1].first).toBe(b.ranges[0].count);
    expect(b.along[0]).toBe(0);
    // the rounded corner is a little shorter than the square one
    const end = b.along[b.ranges[0].count - 1];
    expect(end).toBeGreaterThan(3.3);
    expect(end).toBeLessThanOrEqual(3.5);
    for (let t = 0; t < b.index.length; t += 3) {
      const p = [0, 1, 2].map((k) => Array.from(b.position.slice(b.index[t + k] * 3, b.index[t + k] * 3 + 3)));
      const n = Array.from(b.normal.slice(b.index[t] * 3, b.index[t] * 3 + 3));
      const [u, w] = [p[1].map((v, k) => v - p[0][k]), p[2].map((v, k) => v - p[0][k])];
      const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      expect(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2]).toBeGreaterThan(-1e-9);
    }
    const target = new Float32Array(b.along.length);
    fillPerLead(target, b.ranges, [1, 3]);
    expect(target[b.ranges[0].count - 1]).toBe(1);
    expect(target[b.ranges[1].first]).toBe(3);
  });
});

describe('signal timing', () => {
  it('sends the carry up one full adder after another, inside the time given', () => {
    const s = solved('L04');
    const plan = planOf(s, PLAIN);
    const travel = travelFrom(plan, ['B'], 2.2, () => false);
    const adders = s.circuit.nodes.filter((n) => n.type === 'COMPONENT').sort((a, b) => a.position.x - b.position.x);
    expect(adders).toHaveLength(4);
    const times = adders.map((n) => travel.node.get(n.id)!);
    for (let i = 1; i < 4; i += 1) expect(times[i]).toBeGreaterThan(times[i - 1] + 0.1);
    expect(travel.total).toBeLessThanOrEqual(2.2 + 1e-6);
    expect(travel.node.get('Cout')).toBeGreaterThan(times[3]);
    // A did not change: nothing sets out from it
    expect(travel.node.has('A')).toBe(false);
  });

  it('stops at a register: its output only moves on a tick', () => {
    const s = solved('L08');
    const plan = planOf(s, PLAIN);
    const travel = travelFrom(plan, ['D'], 0.55, keepsState(s.circuit, fullLibrary(s)));
    expect(travel.node.has('Q')).toBe(false);
  });
});

describe('the player\'s own parts', () => {
  it('counts NAND gates by opening every chip, per output pin', () => {
    const count = (id: LogicLevelId, out?: string) => nandCount(solved(id).circuit, fullLibrary(solved(id)), out);
    expect(count('L01', 'Y')).toBe(1);
    expect([count('L02', 'AND'), count('L02', 'OR'), count('L02', 'XOR')]).toEqual([2, 3, 4]);
    // the three outputs share one gate
    expect(count('L02')).toBe(8);
    expect([count('L03', 'Y1'), count('L03', 'Y4')]).toEqual([8, 32]);
  });

  it('offers what the lesson needs, and marks what the player sealed', () => {
    expect(trayParts('L01', {}).map((p) => p.kind)).toEqual(['NAND']);
    const s = solved('L04');
    const tray = trayParts('L04', s.custom);
    expect(tray.some((p) => p.componentKey === 'mine-fulladder@1' && p.own)).toBe(true);
    const main = trayParts('L13', {});
    expect(main.filter((p) => p.kind === 'COMPONENT' && p.own).length).toBeGreaterThanOrEqual(4);
    expect(main.find((p) => p.componentKey === 'teaching-datapath@1')?.own).toBe(false);
  });

  it('puts a part let go over the board into the row under the hand, clear of the others', () => {
    const s = solved('L02');
    const plan = planOf(s, PLAIN);
    const rows = plan.rowZ.map((z, i) => ({ z, x: plan.parts.find((p) => p.row === i)!.node.position.x }));
    const before = plan.parts.length;
    for (const [x, z] of [[0, plan.rowZ[1]], [2.5, (plan.rowZ[0] + plan.rowZ[1]) / 2], [-4, plan.rowZ[2] - 1.6]] as const) {
      const position = editorSpot(s.circuit, rows, PLAIN, x, z);
      const next = reduceCircuit(s, { type: 'addNode', id: 'new', kind: 'NOT', bits: 1, position });
      const p = planOf(next, PLAIN);
      expect(p.parts).toHaveLength(before + 1);
      const spot = p.parts.find((q) => q.node.id === 'new')!;
      expect(p.parts.every((q) => q === spot || Math.abs(q.x - spot.x) >= (q.w + spot.w) / 2 - 1e-6 || q.row !== spot.row)).toBe(true);
      expect(Math.abs(spot.z - z)).toBeLessThan(2.4);
    }
  });
});

describe('guess first, then run the board', () => {
  it.each(Object.keys(EXPERIMENTS) as LogicLevelId[])('%s: the model solution gives the same answer as the reference circuit', (id) => {
    const s = reduceCircuit(solved(id), { type: 'guess', choice: referenceAnswer(id) });
    expect(referenceAnswer(id)).toBeGreaterThanOrEqual(0);
    expect(s.guess).toEqual({ choice: referenceAnswer(id), got: referenceAnswer(id), truth: referenceAnswer(id) });
  });

  it('waits for a complete board, shows the last step on it, and stays out of the draft', () => {
    let s = reduceCircuit(createCircuitState('L01'), { type: 'guess', choice: 0 });
    expect(s.guess).toEqual({ choice: 0, got: null, truth: null });
    expect(reduceCircuit(s, { type: 'reveal' })).toBe(s);
    for (const { action } of solutionScript('L01').build().actions) if (action.type !== 'reset') s = reduceCircuit(s, action);
    s = reduceCircuit(s, { type: 'setInput', port: 'A', value: 0 });
    expect(canReveal(s)).toBe(true);
    s = reduceCircuit(s, { type: 'reveal' });
    expect(s.guess).toEqual({ choice: 0, got: 1, truth: 1 });
    expect(s.inputs.A).toBe(1);
    expect(serializeCircuitDraft(s)).not.toHaveProperty('guess');
    // a pulled lead leaves a pin without a value, and the question open again
    const broken = reduceCircuit(s, { type: 'remove', nodeIds: [], wireIds: [s.circuit.wires.find((w) => w.target === 'Y')!.id] });
    expect(canReveal(broken)).toBe(false);
    expect(reduceCircuit(broken, { type: 'forgetGuess' }).guess).toBeNull();
  });

  it('reports what a wrong board does, not what it should do', () => {
    let s = starterState('L01');
    s = reduceCircuit(s, { type: 'connect', id: 'w', source: 'A', sourceHandle: 'out', target: 'Y', targetHandle: 'in' });
    s = reduceCircuit(s, { type: 'guess', choice: 1 });
    expect(s.guess).toEqual({ choice: 1, got: 0, truth: 1 });
  });
});

/** The card under the parts tray, as `Desk` prints it: a head, then the reason and what to try, all in type of 34. */
describe('the question card', () => {
  const em = 34;
  // mean widths of the card's own face, measured in the browser
  const wide = (ch: string) => (ch.charCodeAt(0) > 0x2e80 ? 1 : ch === ' ' ? 0.26 : /[a-z]/.test(ch) ? 0.55 : /[“”]/.test(ch) ? 0.49 : 0.63);
  const measureText = (s: string) => ({ width: [...s].reduce((w, ch) => w + wide(ch) * em, 0) }) as TextMetrics;
  const room = (TRAY.width - 0.3) * 110;
  const cards = [
    ...(Object.keys(EXPERIMENTS) as LogicLevelId[]).map((id) => [id, (choice: number) => circuitCard(reduceCircuit(solved(id), { type: 'guess', choice }))!] as const),
    ['L14', (choice: number) => programCard(reduceProgram(programDemo().reduce((s, a) => reduceProgram(s, a.action), createProgramState()), { type: 'guess', choice }))] as const,
  ];

  it.each(cards)('%s: has room for the reason and for what to try next, whatever was guessed', (_, card) => {
    const tones = card(0).options.map((o, choice) => {
      const q = card(choice);
      const lines = (text: string, size: number, right: number) => wrap({ measureText }, text, ((room - right) * em) / size).length;
      expect(lines(q.question, 39, 64), q.question).toBeLessThanOrEqual(2);
      expect(lines(q.verdict!.head, 38, 64) + lines(q.verdict!.body, em, 64) + lines(q.next, em, 270), o).toBeLessThanOrEqual(5);
      return q.verdict!.tone;
    });
    expect(tones.filter((t) => t === 'good')).toHaveLength(1);
    expect(tones.filter((t) => t === 'off')).toHaveLength(tones.length - 1);
  });

  it('never cuts a word in two', () => {
    expect(wrap({ measureText }, '拔掉 STORE 的线', em * 5)).toEqual(['拔掉 ', 'STORE 的', '线']);
  });
});

/** What each card says will happen, done by hand on the model board. The numbers in the text are the engine's. */
describe('break it and see', () => {
  const revealed = (id: LogicLevelId) => reduceCircuit(solved(id), { type: 'guess', choice: referenceAnswer(id) });
  const set = (s: CircuitState, inputs: Record<string, number>) => reduceCircuit(s, { type: 'setInputs', inputs });
  const tick = (s: CircuitState) => reduceCircuit(s, { type: 'clock' });
  const out = (s: CircuitState) => liveSnapshot(s)!.outputs;
  const pull = (s: CircuitState, target: string, port: string) => {
    const wires = s.circuit.wires.filter((w) => w.target === target && w.targetHandle === port);
    expect(wires, `${target}.${port}`).toHaveLength(1);
    return reduceCircuit(s, { type: 'remove', nodeIds: [], wireIds: [wires[0].id] });
  };
  const says = (id: LogicLevelId) => EXPERIMENTS[id]!.next;
  const unread = (v: unknown) => typeof v === 'string' && v.includes('X');

  it('L05: with 0 in place of the constant 1, a difference comes out one short', () => {
    const s = set(revealed('L05'), { A: 5, B: 3 });
    const one = s.circuit.nodes.find((n) => n.type === 'CONST')!;
    const [whole, short] = [s, reduceCircuit(s, { type: 'setConst', id: one.id, value: 0 })].map((x) => out(x).Diff as number);
    expect(whole).toBe(5 - 3);
    expect(whole - short).toBe(1);
    expect(says('L05')).toContain('把常量 1 改成 0');
    expect(says('L05')).toContain(`5 − 3：得 ${short}，少了“加一”就少 ${whole - short}`);
  });

  it('L06: without the lead back from q, the bit is gone as soon as E is off', () => {
    const s = revealed('L06');
    const back = s.circuit.wires.find((w) => w.source === 'bit' && w.sourceHandle === 'q' && w.target !== 'Q')!;
    const off = tick(set(s, { E: 0 }));
    expect(out(off).Q).toBe(1);
    expect(unread(out(tick(set(pull(s, back.target, back.targetHandle), { E: 0 }))).Q)).toBe(true);
    expect(says('L06')).toContain('从 q 绕回来的那根线');
  });

  it('L08: fed from D as well, both stages change together', () => {
    let s = pull(revealed('L08'), 'stage2', 'D');
    s = reduceCircuit(s, { type: 'connect', id: 'direct', source: 'D', sourceHandle: 'out', target: 'stage2', targetHandle: 'D' });
    s = tick(set(s, { D: 6 }));
    expect([out(s).Stage1, out(s).Q]).toEqual([6, 6]);
    expect(says('L08')).toContain('把第二级的 D 改接到输入 D');
  });

  it('L09: a word without its select line cannot be read after the next write, and the others can', () => {
    const s = revealed('L09');
    const we = s.circuit.wires.find((w) => w.target === 'cell1' && w.targetHandle === 'E')!.source;
    const select = s.circuit.wires.find((w) => w.target === we && w.source !== 'W')!;
    for (const start of [s, tick(s)]) {
      const cut = tick(set(pull(start, we, select.targetHandle), { D: 6 }));
      expect(cut.inputs).toMatchObject({ Addr: 1, W: 1 });
      expect(readCells(cut).map(unread)).toEqual([false, true, false, false]);
    }
    expect(says('L09')).toContain('拔掉 1 号格的选通线，换个 D 再打一拍：1 号格读不出数了');
  });

  it('L10: without the carry in, the last bit of 9 − 4 cannot be read, and only that one', () => {
    const s = set(revealed('L10'), { A: 9, B: 4, Op: 1 });
    expect(out(s).Y).toBe(5);
    expect(out(pull(s, 'adder', 'Cin')).Y).toMatch(/^[01]{7}X$/);
    expect(says('L10')).toContain('拔掉加法器 Cin 的线，再算 9 − 4：最低位读不出数');
  });

  it('L12: without the line for ADD, even STORE leaves WA unread', () => {
    const s = revealed('L12');
    expect(out(s)).toMatchObject({ Phase: 2, WA: 0, MemWrite: 1 });
    const op2 = s.circuit.wires.find((w) => w.sourceHandle === 'Op2')!;
    const cut = out(pull(s, op2.target, op2.targetHandle));
    expect(unread(cut.WA)).toBe(true);
    expect(cut.MemWrite).toBe(1);
    expect(says('L12')).toContain('STORE 用不着，WA 却也读不出数');
  });

  it('L13: without its enable the IR goes first, and the PC a few ticks later', () => {
    let s = pull(revealed('L13'), 'ir', 'E');
    const first: Record<string, number> = {};
    for (let n = 1; n <= 6; n += 1) {
      s = tick(s);
      for (const pin of ['IR', 'PC']) if (unread(out(s)[pin])) first[pin] ??= n;
    }
    expect(first.IR).toBeLessThan(first.PC);
    expect(first.PC).toBeLessThanOrEqual(4);
    expect(says('L13')).toContain('IR 先读不出数，接着 PC 也读不出了');
  });

  it('L14: with OUT really moved, the judge misses one number', async () => {
    const good = 'LOAD 240\nSTORE 242\nMOVI B, 1\nloop: OUT\nJZ done\nSUB\nJMP loop\ndone: HLT\n';
    const moved = good.replace('loop: OUT\nJZ done', 'loop: JZ done\nOUT');
    const [a, b] = [good, moved].map((source) => createProgramState({ source, caseIndex: 3 }));
    if (!a.assembled.ok || !b.assembled.ok) throw new Error('assembly');
    expect(outAfterJz(a.assembled.words)).toEqual(b.assembled.words);
    // the numbers named in the reason
    const outputs = wholeRun(b.assembled.words, 3).outputs;
    expect(PROGRAM_QUESTION.why).toContain(`只剩 ${outputs.join('、')}。`);
    const grade = await gradeProgram(b);
    expect(grade.passed).toBe(false);
    expect(grade.summary).toContain('缺少 OUT');
    expect(PROGRAM_QUESTION.next).toContain('看判题说少了什么');
    expect((await gradeProgram(a)).passed).toBe(true);
  });
});

describe('the task card', () => {
  const briefs = import.meta.glob<{ default: { id: string; brief: { goal: string; steps?: readonly string[] } } }>('../../src/worlds/logic/levels/L*.level.tsx', { eager: true });

  it('breaks every act into a few short steps', () => {
    const levels = Object.values(briefs).map((m) => m.default);
    expect(levels).toHaveLength(14);
    for (const { id, brief } of levels) {
      expect(brief.steps?.length, id).toBeGreaterThanOrEqual(3);
      expect(brief.steps!.length, id).toBeLessThanOrEqual(5);
      for (const s of brief.steps!) expect(s.length, s).toBeLessThanOrEqual(45);
    }
  });
});

describe('where the demonstration stops', () => {
  it.each(Object.keys(EXPERIMENTS) as LogicLevelId[])('%s: the board does not rest on what the card asks about', (id) => {
    const rest = solved(id);
    const asked = reduceCircuit(rest, { type: 'guess', choice: referenceAnswer(id) });
    const seen = (s: CircuitState) => ({ inputs: s.inputs, outputs: liveSnapshot(s)!.outputs });
    expect(seen(rest)).not.toEqual(seen(asked));
    // a board without a clock answers as soon as its switches stand the right way
    if (!rest.clock) expect(rest.inputs).not.toEqual(asked.inputs);
  });

  it('L14: the machine rests on another n', () => {
    const rest = programDemo().reduce((s, a) => reduceProgram(s, a.action), createProgramState());
    expect(rest.machine!.stop).toBe('halt');
    expect(rest.machine!.outputs).toEqual(CASES[rest.caseIndex].expectedOutput);
    const asked = reduceProgram(rest, { type: 'guess', choice: 0 });
    expect(asked.caseIndex).not.toBe(rest.caseIndex);
    expect(CASES[asked.caseIndex].memory[240]).toBe(3);
  });
});

describe('keepsakes', () => {
  it('gates, adder and memory are read off the boards and have the agreed shape', () => {
    const gates = gatesRelic([solved('L01'), solved('L02'), solved('L03')]);
    expect(fits('L01', 'gates', gates)).toBe(true);
    expect(gates.gates.map((g) => g.nands)).toEqual([1, 2, 3, 4, 8, 32]);
    // boards that were skipped put nothing in the box
    expect(gatesRelic([createCircuitState('L01'), createCircuitState('L02'), solved('L03')]).gates.map((g) => g.name)).toEqual(['选择器', '4 位选择器']);
    expect(fits('L01', 'gates', gatesRelic([createCircuitState('L01'), createCircuitState('L02'), createCircuitState('L03')]))).toBe(true);

    const five = reduceCircuit(solved('L05'), { type: 'setInputs', inputs: { A: 5, B: 3 } });
    expect(adderRelic(five)).toEqual({ a: 5, b: 3, subtract: true, out: 2 });
    expect(fits('L04', 'adder', adderRelic(five))).toBe(true);

    let nine = solved('L09');
    for (const [Addr, D] of [[0, 3], [1, 9], [2, 5], [3, 12]]) nine = reduceCircuit(reduceCircuit(nine, { type: 'setInputs', inputs: { Addr, D, W: 1, R: 0 } }), { type: 'clock' });
    expect(memoryRelic(nine)).toEqual({ bits: 4, cells: [3, 9, 5, 12] });
    expect(fits('L06', 'memory', memoryRelic(nine))).toBe(true);
    // reading them did not tick the board
    expect(liveSnapshot(nine)!.outputs.Q).toBe(12);
  });

  it('the processor carries the program and what it really put out', () => {
    let s = createProgramState();
    for (const c of CARDS.slice(0, 8)) s = reduceProgram(s, { type: 'edit', source: insertCard(s.source, codeLines(s.source).length - 1, c) });
    const { n, ...data } = processorRelic(s);
    expect(n).toBe(3);
    expect(data.outputs).toEqual([3, 2, 1, 0]);
    expect(data.program).toHaveLength(8);
    expect(fits('L10', 'processor', data)).toBe(true);
    const empty = reduceProgram(s, { type: 'edit', source: 'JMP nowhere' });
    const { n: _n, ...rest } = processorRelic(empty);
    expect(fits('L10', 'processor', rest)).toBe(true);
    expect(carriedAs({ from: 'L10', title: '', name: '', kind: 'processor', data, caption: '', own: true }, 'processor')).toEqual(data);
  });
});

describe('instruction cards', () => {
  it('write a program the judge accepts', async () => {
    let s = createProgramState();
    expect(s.source).toBe(STARTER_SOURCE);
    for (const c of CARDS.slice(0, 8)) s = reduceProgram(s, { type: 'edit', source: insertCard(s.source, codeLines(s.source).length - 1, c) });
    expect((await gradeProgram(s)).passed).toBe(true);
  });

  it('go in after the marked line, keep comments, and can be torn out again', () => {
    const source = '; note\nLOAD 240\nloop:\nOUT\nHLT\n';
    expect(codeLines(source).map((l) => l.text)).toEqual(['LOAD 240', 'OUT', 'HLT']);
    expect(insertCard(source, 0, 'SUB')).toBe('; note\nLOAD 240\nSUB\nloop:\nOUT\nHLT\n');
    expect(insertCard(source, -1, 'SUB')).toBe('; note\nSUB\nLOAD 240\nloop:\nOUT\nHLT\n');
    expect(tearOut(source, 1)).toBe('; note\nLOAD 240\nloop:\nHLT\n');
    expect(tearOut(source, 9)).toBe(source);
  });
});

describe('the program on the CPU from L13', () => {
  const program = () => CARDS.slice(0, 8).reduce((s, c) => reduceProgram(s, { type: 'edit', source: insertCard(s.source, codeLines(s.source).length - 1, c) }), createProgramState());

  it('says why the board from L13 cannot be used', () => {
    expect(ownCpuFrom(undefined, false)).toHaveProperty('why');
    expect(ownCpuFrom(solved('L13'), false)).toEqual({ why: 'L13 还没通过，先用参考机' });
    const s = solved('L13');
    const cut = reduceCircuit(s, { type: 'remove', nodeIds: [], wireIds: [s.circuit.wires[0].id] });
    expect((ownCpuFrom(cut, true) as { why: string }).why).toContain('没接线');
  });

  it('agrees with the reference machine on every tick, even when the RAM has another name', () => {
    const s = solved('L13');
    const rename = (id: string) => (id === 'memory' ? 'ram-7' : id);
    const renamed: CircuitState = { ...s, circuit: { ...s.circuit, nodes: s.circuit.nodes.map((n) => ({ ...n, id: rename(n.id) })), wires: s.circuit.wires.map((w) => ({ ...w, source: rename(w.source), target: rename(w.target) })) } };
    for (const board of [s, renamed]) {
      const got = ownCpuFrom(board, true);
      if (!('cpu' in got)) throw new Error(got.why);
      const run = reduceProgram(reduceProgram(program(), { type: 'mount', cpu: got.cpu }), { type: 'run' });
      expect(run.machine!.stop).toBe('halt');
      expect(run.own!.run!.outputs).toEqual([3, 2, 1, 0]);
      expect(run.own!.run!.diff).toBeNull();
      expect(run.own!.run!.runtime.cycle).toBe(run.machine!.runtime.cycle);
    }
  });

  it('names the first tick and pin where a miswired CPU goes its own way', async () => {
    // the memory writes on every tick instead of only when told to
    let s = solved('L13');
    const old = s.circuit.wires.find((w) => w.target === 'memory' && w.targetHandle === 'we')!;
    s = reduceCircuit(s, { type: 'remove', nodeIds: [], wireIds: [old.id] });
    s = reduceCircuit(s, { type: 'connect', id: 'bad', source: 'E', sourceHandle: 'out', target: 'memory', targetHandle: 'we' });
    const got = ownCpuFrom(s, true);
    if (!('cpu' in got)) throw new Error(got.why);
    const start = program();
    if (!start.assembled.ok) throw new Error('assembly');
    const run = reduceProgram(reduceProgram(start, { type: 'mount', cpu: got.cpu }), { type: 'run' });
    const diff = run.own!.run!.diff!;
    // found again by replaying both circuits from power-on
    const words = start.assembled.words;
    const memory = Array(256).fill(0);
    for (const [a, v] of Object.entries(CASES[start.caseIndex].memory)) memory[Number(a)] = v;
    const boot = { cycle: 0, registers: {}, memories: { memory } };
    const mine = createProbe({ ...s.circuit, nodes: s.circuit.nodes.map((n) => (n.type === 'ROM' ? { ...n, words: [...words] } : n)) }, fullLibrary(s));
    const ref = createProbe(machineCircuit(words), machineLibrary());
    let [a, b] = [ref.evaluate({ E: 1, R: 0 }, boot), mine.evaluate({ E: 1, R: 0 }, boot)];
    let tick = 0;
    while (tick < 200 && CPU_PINS.every((p) => a.outputs[p] === b.outputs[p])) {
      [a, b] = [ref.evaluate({ E: 1, R: 0 }, a.state, true), mine.evaluate({ E: 1, R: 0 }, b.state, true)];
      tick += 1;
    }
    expect(tick).toBeGreaterThan(0);
    expect(diff.cycle).toBe(tick);
    expect(diff.want).toBe(a.outputs[diff.pin]);
    expect(diff.got).toBe(b.outputs[diff.pin]);
    // grading looks only at the reference machine
    expect((await gradeProgram(run)).passed).toBe(true);
  });

  it('switching machines or editing starts both over, and neither is kept in the draft', () => {
    const got = ownCpuFrom(solved('L13'), true);
    if (!('cpu' in got)) throw new Error(got.why);
    let s = reduceProgram(reduceProgram(program(), { type: 'mount', cpu: got.cpu }), { type: 'step', unit: 'instruction' });
    expect(s.own!.run!.runtime.cycle).toBe(3);
    expect(Object.keys(serializeProgramDraft(s))).toEqual(['source', 'caseIndex']);
    s = reduceProgram(s, { type: 'edit', source: 'HLT\n' });
    expect(s.machine).toBeNull();
    expect(s.own!.run).toBeNull();
    expect(reduceProgram(s, { type: 'mount', cpu: null }).own).toBeNull();
  });

  it('answers its question by counting outputs of a whole run, with OUT behind the JZ', () => {
    let s = reduceProgram(program(), { type: 'guess', choice: 1 });
    expect(s.guess).toEqual({ choice: 1, got: 0, truth: 0 });
    expect(programCard(s).verdict!.head).toBe('你猜「4 个」，实际是「3 个」');
    if (!s.assembled.ok) throw new Error('assembly');
    // judged before it is put out, the zero is lost; the program on the bench stays as it was written
    expect(wholeRun(outAfterJz(s.assembled.words)!, s.caseIndex).outputs).toHaveLength(3);
    expect(s.machine!.outputs).toHaveLength(4);
    // a loop that never counts down goes on for ever
    s = reduceProgram(createProgramState({ source: 'LOAD 240\nSTORE 242\nloop: OUT\nJZ done\nJMP loop\ndone: HLT\n', caseIndex: 3 }), { type: 'guess', choice: 0 });
    expect(s.guess).toEqual({ choice: 0, got: 2, truth: 0 });
    expect(programCard(s).verdict!.tone).toBe('bad');
    // a program without the two side by side answers nothing yet
    expect(reduceProgram(createProgramState(), { type: 'guess', choice: 1 }).guess?.got).toBeNull();
    expect(reduceProgram(createProgramState({ source: 'LOAD 240\nloop: JZ done\nOUT\nSUB\nJMP loop\ndone: HLT\n', caseIndex: 3 }), { type: 'guess', choice: 1 }).guess?.got).toBeNull();
  });
});
