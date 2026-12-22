import { collect, type StepEvent } from './steps.ts';

/**
 * Stack and circular queue in a contiguous block (slides Ch7 p.38–52).
 *
 * Stack: entries fill cells 0, 1, 2 …; `top` is the number of entries, so the top entry is in
 * cell top − 1. Queue: `head` is the cell of the first entry (where entries leave), `tail`
 * is the next empty cell (where entries join), both wrap around the end of the block — the
 * slides' circular queue whose last cell is "adjacent" to the first. `count` tells a full
 * queue from an empty one (both have head = tail).
 */

export interface StackState {
  readonly cells: readonly (string | null)[];
  readonly top: number;
}

export interface QueueState {
  readonly cells: readonly (string | null)[];
  readonly head: number;
  readonly tail: number;
  readonly count: number;
}

export type StackOp = { readonly op: 'push'; readonly value: string } | { readonly op: 'pop' };
export type QueueOp = { readonly op: 'enqueue'; readonly value: string } | { readonly op: 'dequeue' };

export function emptyStack(capacity: number): StackState {
  return { cells: Array.from({ length: capacity }, () => null), top: 0 };
}

export function emptyQueue(capacity: number): QueueState {
  return { cells: Array.from({ length: capacity }, () => null), head: 0, tail: 0, count: 0 };
}

/** The slides' example (p.51), read from the drawing top to bottom: N O, the tail's empty cell, two more empty ones, then F … M. */
export function courseQueue(): QueueState {
  const cells = ['N', 'O', null, null, null, 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];
  return { cells, head: cells.indexOf('F'), tail: cells.indexOf('O') + 1, count: cells.filter((c) => c !== null).length };
}

export function push(s: StackState, value: string): { state: StackState; event: StepEvent } {
  if (s.top >= s.cells.length) return { state: s, event: { kind: 'push', value, slot: s.top, ok: false, note: `栈满了，${value} 压不进去` } };
  const cells = [...s.cells];
  cells[s.top] = value;
  return { state: { cells, top: s.top + 1 }, event: { kind: 'push', value, slot: s.top, ok: true, note: `${value} 压到栈顶（第 ${s.top} 格）` } };
}

export function pop(s: StackState): { state: StackState; event: StepEvent; value: string | null } {
  if (s.top === 0) return { state: s, value: null, event: { kind: 'pop', value: null, slot: -1, ok: false, note: '栈是空的，弹不出东西' } };
  const slot = s.top - 1;
  const value = s.cells[slot];
  const cells = [...s.cells];
  cells[slot] = null;
  return { state: { cells, top: slot }, value, event: { kind: 'pop', value, slot, ok: true, note: `弹出栈顶的 ${value}` } };
}

export function enqueue(q: QueueState, value: string): { state: QueueState; event: StepEvent } {
  const n = q.cells.length;
  if (q.count >= n) return { state: q, event: { kind: 'enqueue', value, slot: q.tail, ok: false, note: `队列满了，${value} 进不来` } };
  const cells = [...q.cells];
  cells[q.tail] = value;
  const tail = (q.tail + 1) % n;
  return {
    state: { cells, head: q.head, tail, count: q.count + 1 },
    event: { kind: 'enqueue', value, slot: q.tail, ok: true, note: `${value} 放进尾指针指的第 ${q.tail} 格，尾指针${tail < q.tail ? '绕回' : '移到'}第 ${tail} 格` },
  };
}

export function dequeue(q: QueueState): { state: QueueState; event: StepEvent; value: string | null } {
  const n = q.cells.length;
  if (q.count === 0) return { state: q, value: null, event: { kind: 'dequeue', value: null, slot: -1, ok: false, note: '队列是空的' } };
  const value = q.cells[q.head];
  const cells = [...q.cells];
  cells[q.head] = null;
  const head = (q.head + 1) % n;
  return {
    state: { cells, head, tail: q.tail, count: q.count - 1 },
    value,
    event: { kind: 'dequeue', value, slot: q.head, ok: true, note: `${value} 从头指针的第 ${q.head} 格离开，头指针${head < q.head ? '绕回' : '移到'}第 ${head} 格` },
  };
}

export function* runQueue(q0: QueueState, ops: readonly QueueOp[]): Generator<StepEvent, QueueState, void> {
  let q = q0;
  for (const op of ops) {
    const r = op.op === 'enqueue' ? enqueue(q, op.value) : dequeue(q);
    q = r.state;
    yield r.event;
  }
  return q;
}

export function* runStack(s0: StackState, ops: readonly StackOp[]): Generator<StepEvent, { state: StackState; popped: string[] }, void> {
  let s = s0;
  const popped: string[] = [];
  for (const op of ops) {
    if (op.op === 'push') {
      const r = push(s, op.value);
      s = r.state;
      yield r.event;
    } else {
      const r = pop(s);
      s = r.state;
      if (r.value !== null) popped.push(r.value);
      yield r.event;
    }
  }
  return { state: s, popped };
}

export const queueTrace = (q: QueueState, ops: readonly QueueOp[]) => collect(runQueue(q, ops));
export const stackTrace = (s: StackState, ops: readonly StackOp[]) => collect(runStack(s, ops));

/** Queue contents from head to tail. */
export function queueContents(q: QueueState): string[] {
  const out: string[] = [];
  for (let k = 0; k < q.count; k += 1) out.push(q.cells[(q.head + k) % q.cells.length] ?? '?');
  return out;
}

export function opText(op: QueueOp | StackOp): string {
  switch (op.op) {
    case 'enqueue':
      return `入队 ${op.value}`;
    case 'dequeue':
      return '出队';
    case 'push':
      return `压入 ${op.value}`;
    case 'pop':
      return '弹出';
  }
}
