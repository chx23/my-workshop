import { collect, type StepEvent } from './steps.ts';

/**
 * Pretest and posttest loops (slides Ch4 p.63–64) as flowchart walks:
 *
 *   while:  Count ← init; while (Count op limit) do (print Count; Count ← Count + step)
 *   repeat: Count ← init; repeat (print Count; Count ← Count + step) until (Count op limit)
 *
 * The while loop keeps going while its condition holds; the repeat loop stops as soon as its
 * condition holds, and its body always runs at least once.
 */

export type LoopKind = 'while' | 'repeat';
export type LoopOp = 'not' | '<' | '>' | '<=' | '>=' | '=';

export interface LoopProgram {
  readonly kind: LoopKind;
  readonly init: number;
  readonly op: LoopOp;
  readonly limit: number;
  readonly step: number;
}

export interface LoopResult {
  readonly printed: readonly number[];
  readonly bodyRuns: number;
  /** False when the loop was still going after `maxRuns` body executions. */
  readonly halted: boolean;
}

export const LOOP_MAX_RUNS = 12;

export function opHolds(op: LoopOp, a: number, b: number): boolean {
  switch (op) {
    case 'not':
      return a !== b;
    case '<':
      return a < b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '>=':
      return a >= b;
    case '=':
      return a === b;
  }
}

export const OP_TEXT: Record<LoopOp, string> = { not: 'not', '<': '<', '>': '>', '<=': '≤', '>=': '≥', '=': '=' };

export function loopSource(p: LoopProgram): string[] {
  const cond = `Count ${OP_TEXT[p.op]} ${p.limit}`;
  const body = `print Count; Count ← Count + ${p.step}`;
  return p.kind === 'while' ? [`Count ← ${p.init}`, `while (${cond}) do`, `  (${body})`] : [`Count ← ${p.init}`, 'repeat', `  (${body})`, `until (${cond})`];
}

export function* runLoop(p: LoopProgram, maxRuns = LOOP_MAX_RUNS): Generator<StepEvent, LoopResult, void> {
  let count = p.init;
  const printed: number[] = [];
  yield { kind: 'node', node: 'init', count, note: `Count 先设成 ${count}` };
  const body = function* (): Generator<StepEvent, void, void> {
    printed.push(count);
    const before = count;
    count += p.step;
    yield { kind: 'node', node: 'body', count, printed: before, note: `执行循环体：打印 ${before}，Count 变成 ${count}` };
  };
  const test = function* (): Generator<StepEvent, boolean, void> {
    const holds = opHolds(p.op, count, p.limit);
    const goOn = p.kind === 'while' ? holds : !holds;
    yield {
      kind: 'node',
      node: 'test',
      count,
      result: holds,
      note: `判断 Count ${OP_TEXT[p.op]} ${p.limit}：${holds ? '成立' : '不成立'}，${goOn ? '继续循环' : '退出'}`,
    };
    return goOn;
  };
  if (p.kind === 'while') {
    while (yield* test()) {
      if (printed.length >= maxRuns) return { printed, bodyRuns: printed.length, halted: false };
      yield* body();
    }
  } else {
    do {
      if (printed.length >= maxRuns) return { printed, bodyRuns: printed.length, halted: false };
      yield* body();
    } while (yield* test());
  }
  yield { kind: 'node', node: 'end', count, note: `循环结束，循环体一共执行了 ${printed.length} 次` };
  return { printed, bodyRuns: printed.length, halted: true };
}

export function loopTrace(p: LoopProgram, maxRuns = LOOP_MAX_RUNS) {
  return collect(runLoop(p, maxRuns));
}
