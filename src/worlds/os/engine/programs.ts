import type { Cond, Instr, Program, System } from './interleave.ts';

/**
 * The concrete programs of 课件 §3.4, written as atomic steps for the interleaving explorer:
 * the five 买面包 (too much milk) solutions, the bounded-buffer producer–consumer with
 * semaphores, and the dining philosophers under three strategies.
 */

const c = (v: string, cmp: Cond['cmp'], value: number): Cond => ({ v, cmp, value });

/* ---------------- 买面包 ---------------- */

export type BreadPlan = 1 | 2 | 3 | 4 | 5;

export const BREAD_PLANS: readonly { readonly id: BreadPlan; readonly name: string; readonly idea: string }[] = [
  { id: 1, name: '方案一：先看再留便签', idea: '没面包、没便签，就留便签去买，买完撕掉。' },
  { id: 2, name: '方案二：先留便签再看', idea: '先贴便签，再看有没有面包和便签。' },
  { id: 3, name: '方案三：带名字的便签', idea: '各贴各的便签，没看到对方的便签才去买。' },
  { id: 4, name: '方案四：一个等、一个让', idea: 'A 贴便签后一直等到 B 的便签消失；B 看到 A 的便签就放弃。' },
  { id: 5, name: '方案五：原子锁', idea: '买之前 Acquire 锁，买完 Release，一次只放一个人进去。' },
];

function plan1(): Instr[] {
  return [
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 5, text: 'if (noBread)' },
    { op: 'jumpIf', cond: c('note', '!=', 0), to: 5, text: 'if (noNote)' },
    { op: 'set', v: 'note', value: 1, text: 'leave Note' },
    { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
    { op: 'set', v: 'note', value: 0, text: 'remove Note' },
  ];
}

function plan2(): Instr[] {
  return [
    { op: 'set', v: 'note', value: 1, text: 'leave Note' },
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 4, text: 'if (noBread)' },
    { op: 'jumpIf', cond: c('note', '!=', 0), to: 4, text: 'if (noNote)' },
    { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
    { op: 'set', v: 'note', value: 0, text: 'remove Note' },
  ];
}

function plan3(me: string, other: string): Instr[] {
  return [
    { op: 'set', v: me, value: 1, text: `leave ${me}` },
    { op: 'jumpIf', cond: c(other, '!=', 0), to: 4, text: `if (no ${other})` },
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 4, text: 'if (noBread)' },
    { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
    { op: 'set', v: me, value: 0, text: `remove ${me}` },
  ];
}

function plan4(who: 0 | 1): Instr[] {
  if (who === 0) {
    return [
      { op: 'set', v: 'note1', value: 1, text: 'leave note1' },
      { op: 'jumpIf', cond: c('note2', '!=', 0), to: 1, text: 'while (note2) do nothing' },
      { op: 'jumpIf', cond: c('bread', '!=', 0), to: 4, text: 'if (noBread)' },
      { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
      { op: 'set', v: 'note1', value: 0, text: 'remove note1' },
    ];
  }
  return [
    { op: 'set', v: 'note2', value: 1, text: 'leave note2' },
    { op: 'jumpIf', cond: c('note1', '!=', 0), to: 4, text: 'if (no note1)' },
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 4, text: 'if (noBread)' },
    { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
    { op: 'set', v: 'note2', value: 0, text: 'remove note2' },
  ];
}

function plan5(): Instr[] {
  return [
    { op: 'acquire', v: 'lock', text: 'breadlock.Acquire()' },
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 3, text: 'if (noBread)' },
    { op: 'add', v: 'bread', by: 1, text: 'buy bread' },
    { op: 'release', v: 'lock', text: 'breadlock.Release()' },
  ];
}

/** Roommates A and B with an empty fridge, both following the chosen plan. */
export function breadSystem(plan: BreadPlan): System {
  const pair: [Instr[], Instr[]] =
    plan === 1 ? [plan1(), plan1()] : plan === 2 ? [plan2(), plan2()] : plan === 3 ? [plan3('note1', 'note2'), plan3('note2', 'note1')] : plan === 4 ? [plan4(0), plan4(1)] : [plan5(), plan5()];
  return {
    programs: [
      { name: 'A', code: pair[0] },
      { name: 'B', code: pair[1] },
    ],
    init: { bread: 0, note: 0, note1: 0, note2: 0, lock: 0 },
  };
}

/** The table of 课件 p63: no agreement at all, and one shopping trip is several steps long. */
export function casualBreadSystem(): System {
  const code = (): Instr[] => [
    { op: 'jumpIf', cond: c('bread', '!=', 0), to: 4, text: '查看冰箱' },
    { op: 'noop', text: '离开家' },
    { op: 'noop', text: '购买面包' },
    { op: 'add', v: 'bread', by: 1, text: '放进冰箱' },
  ];
  return {
    programs: [
      { name: 'A', code: code() },
      { name: 'B', code: code() },
    ],
    init: { bread: 0, note: 0, note1: 0, note2: 0, lock: 0 },
  };
}

/* ---------------- 生产者–消费者 ---------------- */

export interface PcConfig {
  /** Buffer capacity N. */
  readonly size: number;
  /** Items the producer makes (and the consumer takes). */
  readonly items: number;
  readonly empty: number;
  readonly full: number;
  readonly mutex: number;
  /** Producer takes P(empty) before P(mutex) (correct) or the other way round. */
  readonly producerOrder: 'emptyFirst' | 'mutexFirst';
}

export const PC_CORRECT = (size: number, items: number): PcConfig => ({ size, items, empty: size, full: 0, mutex: 1, producerOrder: 'emptyFirst' });

/** Step index (within the producer) of the P(empty) instruction for a given order. */
export function producerWaitStep(order: PcConfig['producerOrder']): number {
  return order === 'emptyFirst' ? 0 : 1;
}

export function pcSystem(cfg: PcConfig): System {
  const pEmpty: Instr = { op: 'P', v: 'empty', text: 'P(empty)' };
  const pMutex: Instr = { op: 'P', v: 'mutex', text: 'P(mutex)' };
  const producer: Instr[] = [
    ...(cfg.producerOrder === 'emptyFirst' ? [pEmpty, pMutex] : [pMutex, pEmpty]),
    { op: 'load', v: 'count', text: 'r = count' },
    { op: 'store', v: 'count', by: 1, check: c('count', '<=', cfg.size), message: '缓冲区已满还往里放：数据溢出', text: '放入一项；count = r + 1' },
    { op: 'V', v: 'mutex', text: 'V(mutex)' },
    { op: 'V', v: 'full', text: 'V(full)' },
    { op: 'add', v: 'made', by: 1, text: '已生产 + 1' },
    { op: 'jumpIf', cond: c('made', '<', cfg.items), to: 0, text: '还没做完就继续' },
  ];
  const consumer: Instr[] = [
    { op: 'P', v: 'full', text: 'P(full)' },
    { op: 'P', v: 'mutex', text: 'P(mutex)' },
    { op: 'load', v: 'count', text: 'r = count' },
    { op: 'store', v: 'count', by: -1, check: c('count', '>=', 0), message: '缓冲区是空的还去取：取到了不存在的数据', text: '取出一项；count = r − 1' },
    { op: 'V', v: 'mutex', text: 'V(mutex)' },
    { op: 'V', v: 'empty', text: 'V(empty)' },
    { op: 'add', v: 'used', by: 1, text: '已消费 + 1' },
    { op: 'jumpIf', cond: c('used', '<', cfg.items), to: 0, text: '还没吃完就继续' },
  ];
  return {
    programs: [
      { name: '生产者', code: producer },
      { name: '消费者', code: consumer },
    ],
    init: { empty: cfg.empty, full: cfg.full, mutex: cfg.mutex, count: 0, made: 0, used: 0 },
    finalChecks: [{ cond: c('count', '==', 0), message: `${cfg.items} 项都生产、消费完了，缓冲区计数却不是 0：有一次更新被覆盖了` }],
  };
}

/* ---------------- 哲学家就餐 ---------------- */

export type DiningStrategy = 'naive' | 'rightFirst' | 'ordered' | 'waiter';

export const DINING_STRATEGIES: readonly { readonly id: DiningStrategy; readonly name: string; readonly idea: string }[] = [
  { id: 'naive', name: '各拿左手边', idea: '每人先拿左边的叉子，再拿右边的。' },
  { id: 'rightFirst', name: '各拿右手边', idea: '每人先拿右边的叉子，再拿左边的。' },
  { id: 'ordered', name: '按编号拿', idea: '每人先拿两把叉子里编号小的那把，再拿编号大的。' },
  { id: 'waiter', name: '服务员限座', idea: '服务员最多让 N − 1 个人同时坐下拿叉子。' },
];

export function forkVar(k: number): string {
  return `fork${k}`;
}

/** Fork k lies between philosopher k−1 and k; philosopher i uses fork i (left) and fork i+1 (right). */
export function forksOf(i: number, n: number): [number, number] {
  return [i, (i + 1) % n];
}

export function philosopherProgram(i: number, n: number, strategy: DiningStrategy): Program {
  const [left, right] = forksOf(i, n);
  const [first, second] = strategy === 'ordered' ? [Math.min(left, right), Math.max(left, right)] : strategy === 'rightFirst' ? [right, left] : [left, right];
  const take = (k: number): Instr => ({ op: 'acquire', v: forkVar(k), text: `拿起叉子 ${k}` });
  const put = (k: number): Instr => ({ op: 'release', v: forkVar(k), text: `放下叉子 ${k}` });
  const meal: Instr[] = [take(first), take(second), { op: 'noop', text: '吃饭' }, put(second), put(first)];
  const code = strategy === 'waiter' ? [{ op: 'P', v: 'seats', text: '请服务员给个座位' } as Instr, ...meal, { op: 'V', v: 'seats', text: '离座' } as Instr] : meal;
  return { name: `哲学家 ${i}`, code };
}

export function diningSystem(n: number, strategy: DiningStrategy): System {
  const init: Record<string, number> = {};
  for (let k = 0; k < n; k += 1) init[forkVar(k)] = 0;
  if (strategy === 'waiter') init.seats = n - 1;
  return { programs: Array.from({ length: n }, (_, i) => philosopherProgram(i, n, strategy)), init };
}
