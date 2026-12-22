import type { MachineState } from '../../cpu/engine/machine.ts';
import { toI16 } from '../../cpu/engine/isa.ts';
import type { ExprNode, FnDeclNode, StmtNode } from '../engine/parser.ts';
import type { CompileResult } from '../engine/pipeline.ts';
import { replay } from '../levels/execution.ts';
import { gapsOf, mainOf, type Gap } from '../levels/galley.ts';
import { stripText } from './pipelineLayout.ts';

/**
 * The jump map of `main` as a sloping track, straight from the compiled program. Every statement is
 * a stop beside the rail. Below a condition lies a switch: straight on when it holds, off to the right
 * when it does not. The bottom of a loop leads back up on the left. Coordinates are track units: x across, y down is minus.
 */

export type Point = readonly [number, number];

export interface Stop {
  readonly id: string;
  readonly nodeId: string;
  readonly kind: 'do' | 'test' | 'end';
  readonly loop: boolean;
  readonly text: string;
  readonly y: number;
  /** How many blocks it stands in. */
  readonly depth: number;
  /** First instruction of the stop, and the last one that belongs to it. */
  readonly from: number;
  readonly to: number;
  readonly span: { readonly start: number; readonly end: number };
}

export interface Lane {
  readonly from: string;
  readonly to: string;
  readonly kind: 'next' | 'yes' | 'no' | 'back';
  readonly points: readonly Point[];
}

/** A jump instruction and the lane it sends the carriage down. */
export interface Jump {
  readonly at: Point;
  readonly side: 'left' | 'right';
  readonly text: string;
}

export interface Track {
  readonly stops: readonly Stop[];
  readonly lanes: readonly Lane[];
  readonly jumps: readonly Jump[];
  /** Where a new statement can be let in. */
  readonly gaps: readonly { readonly gap: Gap; readonly y: number; readonly depth: number }[];
  readonly height: number;
}

const PITCH = 0.63;
/** The rail runs at x = 0; the plates stand to the right of it. */
export const PLATE = { x: 1.88, width: 3.2 } as const;
const RIGHT = PLATE.x + PLATE.width / 2 + 0.3;
const LEFT = 0.62;
const NEST = 0.36;
const STEP_OUT = 0.24;

const brief = (source: string, a: number, b: number) => source.slice(a, b).replace(/\s+/g, ' ').trim();

export function planTrack(compiled: CompileResult, source: string): Track {
  const main = mainOf(compiled.ast);
  if (!main) return { stops: [], lanes: [], jumps: [], gaps: [], height: 1 };
  const stops: Stop[] = [];
  const lanes: Lane[] = [];
  const jumps: Jump[] = [];
  const gapAt = new Map(gapsOf(source, main).map((g) => [g.id, g]));
  const gaps: { gap: Gap; y: number; depth: number }[] = [];
  const entry = new Map(compiled.sourceMap.map((e) => [e.astNodeId, e]));
  const asm = compiled.assembly.split('\n');
  const addrOf = (line: number) => compiled.assembled?.lineToAddr[line];
  /** The first jump of kind `op` on or after an assembly line. */
  const jump = (op: string, from: number, to: number) => {
    for (let l = from; l <= to; l += 1) {
      const text = stripText(asm[l - 1] ?? '');
      const label = text.startsWith(`${op} `) ? text.slice(op.length + 1) : null;
      if (label !== null) {
        const target = compiled.assembled?.labels[label] ?? compiled.assembled?.labels[`__mc_${label}`];
        return { line: l, text: target === undefined ? text : `${op} ${target.toString(16).toUpperCase().padStart(3, '0')}` };
      }
    }
    return null;
  };
  interface Loose { from: string; kind: Lane['kind']; points: Point[] }
  let y = 0;
  let last = 0;
  let depth = -1;

  const join = (loose: Loose[], to: string, top: number) => loose.forEach((l) => lanes.push({ from: l.from, to, kind: l.kind, points: [...l.points, [0, top]] }));
  const depthOf = (s: StmtNode): number => (s.kind === 'WhileStmt' ? 1 + depthIn(s.body) : s.kind === 'IfStmt' ? 1 + Math.max(depthIn(s.thenBranch), s.elseBranch ? depthIn(s.elseBranch) : 0) : 0);
  const depthIn = (s: StmtNode): number => (s.kind === 'BlockStmt' ? Math.max(0, ...s.statements.map(depthOf)) : depthOf(s));

  const add = (node: StmtNode, kind: Stop['kind'], text: string, loose: Loose[], cond: ExprNode | null): Stop => {
    const e = entry.get(node.nodeId);
    const c = cond ? entry.get(cond.nodeId) : null;
    const test = c && e ? jump('JZ', c.asmEndLine + 1, e.asmEndLine) : null;
    const stop: Stop = {
      id: node.nodeId, nodeId: node.nodeId, kind, loop: node.kind === 'WhileStmt', text, y, depth,
      from: e?.addrStart ?? -1,
      to: test ? addrOf(test.line) ?? -1 : e?.addrEnd ?? -1,
      span: node.span,
    };
    join(loose, stop.id, y);
    stops.push(stop);
    last = y;
    y -= PITCH;
    return stop;
  };
  const bypass = (t: Stop, x: number, end: number): Point[] => [[0, t.y], [0, t.y - PITCH / 2], [x, t.y - PITCH / 2], [x, end], [0, end]];
  const straight = (s: Stop, kind: Lane['kind']): Loose => ({ from: s.id, kind, points: [[0, s.y]] });

  const block = (s: StmtNode, path: string, loose: Loose[]): Loose[] => {
    const list = s.kind === 'BlockStmt' ? s.statements : [s];
    let open = loose;
    depth += 1;
    list.forEach((stmt, i) => {
      const gap = gapAt.get(`${path}/${i}`);
      if (gap) gaps.push({ gap, y: y + PITCH / 2, depth });
      open = statement(stmt, `${path}/${i}`, open);
    });
    const end = gapAt.get(`${path}/${list.length}`);
    if (end) {
      if (!list.length) y -= PITCH * 0.55;
      gaps.push({ gap: end, y: list.length ? y + PITCH / 2 : y + PITCH * 0.78, depth });
    }
    // the end of a block and the place behind it must not fall together
    if (depth) y -= STEP_OUT;
    depth -= 1;
    return open;
  };

  const statement = (s: StmtNode, path: string, loose: Loose[]): Loose[] => {
    if (s.kind === 'BlockStmt') return block(s, path, loose);
    if (s.kind === 'WhileStmt') {
      const t = add(s, 'test', `while (${brief(source, s.condition.span.start, s.condition.span.end)})`, loose, s.condition);
      const deep = NEST * depthIn(s.body);
      const ends = block(s.body, `${path}.body`, [straight(t, 'yes')]);
      const low = y + STEP_OUT + PITCH / 2;
      for (const e of ends) lanes.push({ from: e.from, to: t.id, kind: 'back', points: [...e.points, [0, low], [-LEFT - deep, low], [-LEFT - deep, t.y + PITCH / 2], [0, t.y + PITCH / 2], [0, t.y]] });
      const e = entry.get(s.nodeId);
      const c = entry.get(s.condition.nodeId);
      const off = c && e ? jump('JZ', c.asmEndLine + 1, e.asmEndLine) : null;
      // the last jump of the loop is the one that leads back to its top
      const back = e ? jump('JMP', e.asmEndLine - 1, e.asmEndLine) : null;
      if (off) jumps.push({ at: [RIGHT + deep, t.y - PITCH / 2], side: 'right', text: off.text });
      if (back) jumps.push({ at: [-LEFT - deep, low], side: 'left', text: back.text });
      return [{ from: t.id, kind: 'no', points: bypass(t, RIGHT + deep, y + PITCH / 2) }];
    }
    if (s.kind === 'IfStmt') {
      const t = add(s, 'test', `if (${brief(source, s.condition.span.start, s.condition.span.end)})`, loose, s.condition);
      const out = RIGHT + NEST * (depthOf(s) - 1);
      const yes = block(s.thenBranch, `${path}.then`, [straight(t, 'yes')]);
      const e = entry.get(s.nodeId);
      const c = entry.get(s.condition.nodeId);
      const off = c && e ? jump('JZ', c.asmEndLine + 1, e.asmEndLine) : null;
      if (off) jumps.push({ at: [out, t.y - PITCH / 2], side: 'right', text: off.text });
      const turn = bypass(t, out, y + PITCH / 2);
      if (!s.elseBranch) return [...yes, { from: t.id, kind: 'no', points: turn }];
      const top = y + PITCH / 2;
      const no = block(s.elseBranch, `${path}.else`, [{ from: t.id, kind: 'no', points: turn }]);
      return [...yes.map((l): Loose => ({ ...l, points: [...l.points, [0, top + 0.12], [-LEFT, top + 0.12], [-LEFT, y + PITCH / 2], [0, y + PITCH / 2]] })), ...no];
    }
    const text = brief(source, s.span.start, s.span.end);
    const stop = add(s, s.kind === 'ReturnStmt' ? 'end' : 'do', text, loose, null);
    return s.kind === 'ReturnStmt' ? [] : [straight(stop, 'next')];
  };
  block(main.body, main.name, []);
  return { stops, lanes, jumps, gaps, height: -last };
}

/* ---------------- the run ---------------- */

export interface Visit {
  readonly stop: string;
  /** Instructions executed before the stop was reached. */
  readonly at: number;
  /** The scalar variables of `main` as they stood on arrival. */
  readonly vars: readonly number[];
  readonly out: number;
}

export interface Trip {
  readonly names: readonly string[];
  readonly visits: readonly Visit[];
  /** The machine never came to its end: the carriage goes round and round. */
  readonly endless: boolean;
  /** Times the carriage was led back up. */
  readonly laps: number;
}

const MAX_VISITS = 600;

export function rideTrack(compiled: CompileResult, inputs: readonly number[], track: Track, main: FnDeclNode | null = mainOf(compiled.ast)): Trip {
  const layout = main ? compiled.functions[main.name] : undefined;
  const slots = layout?.locals.filter((l) => l.kind === 'local') ?? [];
  const names = [...new Set(slots.map((s) => s.name))];
  const visits: Visit[] = [];
  const starts = new Map(track.stops.filter((s) => s.from >= 0).map((s) => [s.from, s]));
  let first: number | null = null;
  const read = (m: MachineState) => names.map((n) => toI16(m.memory[(first! + slots.find((s) => s.name === n)!.offsetFromFp) & 0xfff]));
  const m = replay(compiled, inputs, (state) => {
    const stop = starts.get(state.pc);
    if (!stop || visits.length >= MAX_VISITS || state.halted) return;
    first ??= state.fp;
    visits.push({ stop: stop.id, at: state.instructionCount, vars: read(state), out: state.outNum.length });
  });
  const back = new Set(track.lanes.filter((l) => l.kind === 'back').map((l) => `${l.from}>${l.to}`));
  let laps = 0;
  for (let i = 1; i < visits.length; i += 1) if (back.has(`${visits[i - 1].stop}>${visits[i].stop}`)) laps += 1;
  return { names, visits, endless: Boolean(m && !m.halted), laps };
}

/** The lane between two stops that follow each other. */
export function laneBetween(track: Track, from: string, to: string): Lane | null {
  return track.lanes.find((l) => l.from === from && l.to === to) ?? null;
}
/** How many visits the machine has reached after `done` instructions. */
export function visitsAt(visits: readonly { readonly at: number }[], done: number): number {
  let n = 0;
  while (n < visits.length && visits[n].at <= done) n += 1;
  return n;
}
