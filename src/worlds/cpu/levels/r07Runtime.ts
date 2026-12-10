import type { GradeResult } from '../../../platform/contracts.ts';
import { assemble, type AssembleResult } from '../engine/assembler.ts';
import { toI16 } from '../engine/isa.ts';
import { createMachine, runMachine } from '../engine/machine.ts';
import { schedulePipeline, traceInstructionStream, type PipelineResult, type PipeInstr } from '../engine/pipeline.ts';

/**
 * R07 五级流水线: a straight-line CS-RISC-16 program whose instruction order the player may change
 * (compiler scheduling) and whose forwarding unit the player may switch on (hardware). The pipeline
 * engine recomputes the cycle count from the real instruction stream; the real machine checks
 * that the reordered program still prints the same result on several data sets.
 */

export const R07_BODY: readonly string[] = [
  'MOVI R6, 0x600       ; R6 指向数据',
  'LDR R1, [R6 + 0]     ; R1 = a',
  'LDR R2, [R6 + 1]     ; R2 = b',
  'ADD R1, R1, R2       ; R1 = a + b',
  'LDR R3, [R6 + 2]     ; R3 = c',
  'LDR R4, [R6 + 3]     ; R4 = d',
  'SUB R3, R3, R4       ; R3 = c − d',
  'MUL R5, R1, R3       ; R5 = (a + b)(c − d)',
  'OUT R5',
];
const TRAILER = 'HLT\n\n.data 0x600\n  .word 7, 5, 9, 4';

export const R07_BUDGET = 14;

/** Extra data sets the grader also runs (a, b, c, d). */
export const R07_DATA: readonly (readonly [number, number, number, number])[] = [
  [7, 5, 9, 4],
  [-3, 11, 2, 8],
  [100, -40, -6, 7],
];

export interface R07State {
  /** Permutation of R07_BODY indices, top to bottom. */
  readonly order: readonly number[];
  readonly forwarding: boolean;
  /** Clock cycle shown in the 3D lanes (0 = before the first fetch). */
  readonly cycle: number;
  readonly playing: boolean;
}

export type R07Action =
  | { readonly type: 'move'; readonly from: number; readonly to: number }
  | { readonly type: 'forwarding'; readonly on: boolean }
  | { readonly type: 'cycle'; readonly n: number }
  | { readonly type: 'clock' }
  | { readonly type: 'play'; readonly on: boolean };

export function r07Source(order: readonly number[]): string {
  return `${order.map((i) => R07_BODY[i]).join('\n')}\n${TRAILER}`;
}

const asmCache = new Map<string, AssembleResult>();
function assembled(order: readonly number[]): AssembleResult {
  const key = order.join(',');
  let a = asmCache.get(key);
  if (!a) {
    a = assemble(r07Source(order));
    asmCache.set(key, a);
  }
  return a;
}

const streamCache = new Map<string, readonly PipeInstr[]>();
export function r07Stream(order: readonly number[]): readonly PipeInstr[] {
  const key = order.join(',');
  let s = streamCache.get(key);
  if (!s) {
    s = traceInstructionStream(assembled(order)).stream;
    streamCache.set(key, s);
  }
  return s;
}

export function r07Schedule(s: Pick<R07State, 'order' | 'forwarding'>): PipelineResult {
  return schedulePipeline(r07Stream(s.order), { forwarding: s.forwarding });
}

function dataMemory(d: readonly number[]): Record<number, number> {
  return { 0x600: d[0] & 0xffff, 0x601: d[1] & 0xffff, 0x602: d[2] & 0xffff, 0x603: d[3] & 0xffff };
}

/** OUT values of a program order for one data set (null on fault / no halt). */
export function r07Output(order: readonly number[], d: readonly number[]): number[] | null {
  const m = createMachine(assembled(order), { initialMemory: dataMemory(d) });
  runMachine(m, 200);
  return m.halted && !m.fault ? m.outNum.map(toI16) : null;
}

export const R07_IDENTITY: readonly number[] = R07_BODY.map((_, i) => i);

export function createR07State(draft?: unknown): R07State {
  const base: R07State = { order: R07_IDENTITY, forwarding: false, cycle: 0, playing: false };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as { order?: unknown; forwarding?: unknown };
  const ok = Array.isArray(d.order) && d.order.length === R07_BODY.length && [...d.order].sort((a, b) => a - b).every((v, i) => v === i);
  return ok ? { ...base, order: d.order as number[], forwarding: d.forwarding === true } : base;
}

export function serializeR07(s: R07State) {
  return { order: s.order, forwarding: s.forwarding };
}

export function reduceR07(s: R07State, a: R07Action): R07State {
  switch (a.type) {
    case 'move': {
      const n = s.order.length;
      if (a.from < 0 || a.from >= n || a.to < 0 || a.to >= n || a.from === a.to) return s;
      const order = [...s.order];
      const [x] = order.splice(a.from, 1);
      order.splice(a.to, 0, x);
      return { ...s, order, cycle: 0, playing: false };
    }
    case 'forwarding':
      return { ...s, forwarding: a.on, cycle: 0, playing: false };
    case 'cycle': {
      const max = r07Schedule(s).totalCycles;
      return { ...s, cycle: Math.max(0, Math.min(max, Math.floor(a.n))) };
    }
    case 'clock': {
      const max = r07Schedule(s).totalCycles;
      const cycle = s.cycle >= max ? 0 : s.cycle + 1;
      return { ...s, cycle, playing: s.playing && cycle < max };
    }
    case 'play':
      return { ...s, playing: a.on, cycle: a.on && s.cycle >= r07Schedule(s).totalCycles ? 0 : s.cycle };
    default:
      return s;
  }
}

export function gradeR07(s: R07State): GradeResult {
  const sched = r07Schedule(s);
  const sameResult = R07_DATA.map((d) => {
    const want = r07Output(R07_IDENTITY, d);
    const got = r07Output(s.order, d);
    return { d, want, got, ok: got !== null && want !== null && got.join(',') === want.join(',') };
  });
  const resultOk = sameResult.every((r) => r.ok);
  const bad = sameResult.find((r) => !r.ok);
  const fast = sched.totalCycles <= R07_BUDGET;
  const checks = [
    {
      label: '结果不变',
      passed: resultOk,
      detail: resultOk
        ? `3 组数据的输出都和原程序一样（例如 ${sameResult[0].want?.join(' ')}）`
        : `a, b, c, d = ${bad!.d.join(', ')} 时，原程序输出 ${bad!.want?.join(' ') ?? '—'}，调整后输出 ${bad!.got?.join(' ') ?? '出错'}：有指令被挪到了它依赖的指令前面`,
    },
    {
      label: `总周期 ≤ ${R07_BUDGET}`,
      passed: fast,
      detail: `${s.forwarding ? '开转发' : '不转发'}，共 ${sched.totalCycles} 个周期（停顿 ${sched.stallCycles} 拍，CPI ${sched.cpi.toFixed(2)}）${fast ? '' : `，还要再省 ${sched.totalCycles - R07_BUDGET} 拍`}`,
    },
  ];
  return {
    passed: resultOk && fast,
    summary: resultOk && fast ? `${sched.totalCycles} 个周期跑完，结果不变` : !resultOk ? '调整顺序后结果变了' : `还需 ${sched.totalCycles - R07_BUDGET} 个周期的优化`,
    checks,
    metrics: [
      { label: '周期', value: String(sched.totalCycles) },
      { label: 'CPI', value: sched.cpi.toFixed(2) },
      { label: '停顿', value: String(sched.stallCycles) },
    ],
    focus: !fast ? { kind: 'stalls', rows: sched.rows.filter((r) => r.stalls > 0).map((r) => r.instr.index) } : undefined,
  };
}
