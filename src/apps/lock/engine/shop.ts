import { bitsOf, faultOf, gcd, heaviestFirst, inverseOf, isGrowing, publicOf, sameBits, show, slipIn, sum, takeOff, unlock, weigh, type LockKey } from './knapsack.ts';
import { bitsOfText, groupsOf, textOfBits } from './message.ts';

/** The florist's order book: what customers will want to lock. */
export const ORDERS = ['ROSE', 'LILY', 'IRIS'] as const;
/** What can be cut at the bench: weights of 1–40, and two number wheels of two digits each. */
export const HEAVIEST = 40;
export const WHEEL = { min: 2, max: 99 } as const;

export interface Delivered {
  readonly order: string;
  readonly numbers: readonly number[];
  readonly read: string;
}
/** Locks an order letter by letter and opens it again with the same key. */
export function deliver(key: LockKey, order: string): Delivered {
  const outside = publicOf(key);
  const numbers = groupsOf(bitsOfText(order)).map((g) => weigh(outside, g));
  const back = numbers.flatMap((n) => unlock(key, n)?.bits ?? []);
  return { order, numbers, read: back.length ? textOfBits(back) : '□'.repeat(order.length) };
}

/** How many of all messages a stranger reads off the public weights with the rule from behind the door. */
export function readByStrangers(key: LockKey): number {
  const outside = publicOf(key), n = outside.length;
  let read = 0;
  for (let v = 0; v < 2 ** n; v += 1) {
    const sent = bitsOf(v, n);
    if (sameBits(takeOff(outside, weigh(outside, sent)).bits, sent)) read += 1;
  }
  return read;
}

export type CheckId = 'growing' | 'room' | 'coprime' | 'hidden' | 'orders';
export interface Check {
  readonly id: CheckId;
  readonly passed: boolean;
  readonly label: string;
  /** What is so, or what is wrong and one message that shows it. */
  readonly detail: string;
  /** For the narrow window in the scene. */
  readonly brief: string;
}

function growing({ weights }: LockKey): Check {
  const at = slipIn(weights), label = '每个私有砝码都比前面全部加起来还重';
  if (at < 0) return { id: 'growing', passed: true, label, detail: `${weights.join('、')}，从最重的开始，一眼就能定`, brief: '私有砝码一眼可分' };
  const before = sum(weights.slice(0, at));
  // everything before it together weighs at least as much: the rule takes the wrong one
  const sent = weights.map((_, i) => (i < at ? 1 : 0));
  const read = takeOff(weights, weigh(weights, sent)).bits;
  return { id: 'growing', passed: false, label, detail: `第 ${at + 1} 个是 ${weights[at]}，前面加起来已经有 ${before}。消息 ${show(sent)} 会被读成 ${show(read)}`, brief: `第 ${at + 1} 个 ${weights[at]} 不比前面的 ${before} 重` };
}
function room(key: LockKey): Check {
  const all = sum(key.weights), label = '模数大于私有砝码的总和';
  if (key.modulus > all) return { id: 'room', passed: true, label, detail: `总和 ${all}，模数 ${key.modulus}，转盘装得下`, brief: `模数 ${key.modulus} 大于总和 ${all}` };
  const sent = key.weights.map(() => 1), load = all % key.modulus;
  return { id: 'room', passed: false, label, detail: `总和 ${all}，模数只有 ${key.modulus}。消息 ${show(sent)} 该停在 ${all}，转盘绕过一圈停在 ${load}，读成 ${show(takeOff(key.weights, load).bits)}`, brief: `总和 ${all}，模数只有 ${key.modulus}` };
}
/** One sentence on what a shared factor breaks. */
export function sayFault(key: LockKey): string {
  const f = faultOf(key), outside = publicOf(key);
  if (!f) return '';
  if (f.kind === 'clash') return `消息 ${show(f.a)} 和 ${show(f.b)} 都重 ${f.total}，分不出是哪一条`;
  if (f.kind === 'unreachable') return `转盘只停在 ${f.factor} 的倍数上，永远到不了 ${key.weights[f.index]}，消息 ${show(f.bits)}（总重 ${outside[f.index]}）转不回来`;
  return `转盘上的 ${f.marks[0]} 和 ${f.marks[1]} 会转到同一格，没有乘数能把它们分开`;
}
function coprime(key: LockKey): Check {
  const g = gcd(key.multiplier, key.modulus), y = inverseOf(key), label = '乘数和模数没有公因数';
  return g === 1
    ? { id: 'coprime', passed: true, label, detail: `乘回去用 ${y}：${key.multiplier} × ${y} 除以 ${key.modulus} 余 1`, brief: `乘回去用 ${y}` }
    : { id: 'coprime', passed: false, label, detail: `${key.multiplier} 和 ${key.modulus} 都能被 ${g} 整除。${sayFault(key)}`, brief: `都能被 ${g} 整除，转不回来` };
}
function hidden(key: LockKey): Check {
  const outside = publicOf(key), sorted = heaviestFirst(outside).map((i) => outside[i]).reverse();
  const label = '公开砝码看不出轻重次序', open = isGrowing(sorted), read = readByStrangers(key), all = 2 ** outside.length;
  if (!open) return { id: 'hidden', passed: true, label, detail: `挂出去的是 ${outside.join('、')}，照搬你的办法会解错 ${all - read} 种`, brief: `外人会解错 ${all - read} 种` };
  const sent = bitsOf(2 ** outside.length - 2, outside.length);
  return { id: 'hidden', passed: false, label, detail: `挂出去的 ${outside.join('、')} 仍是一个比一个重得多。外人照你的办法，${weigh(outside, sent)} 一眼就看出是 ${show(sent)}，${all} 种全能解开，等于没锁`, brief: '外人一眼就能解开' };
}
function orders(key: LockKey): Check {
  const all = ORDERS.map((o) => deliver(key, o)), wrong = all.find((d) => d.read !== d.order), label = `${ORDERS.length} 张订单都能锁上再还原`;
  if (!wrong) return { id: 'orders', passed: true, label, detail: `${ORDERS.join('、')}，一个字母都不差`, brief: `${ORDERS.join('、')} 全对` };
  const at = [...wrong.order].findIndex((c, i) => c !== wrong.read[i]);
  const locked = `${wrong.order} 的 ${wrong.order[at]} 锁成 ${wrong.numbers.slice(at * 2, at * 2 + 2).join('、')}`;
  return inverseOf(key) === null
    ? { id: 'orders', passed: false, label, detail: `${locked}，门里转不回来`, brief: `${wrong.order} 打不开` }
    : { id: 'orders', passed: false, label, detail: `${locked}，打开却成了 ${wrong.read[at]}`, brief: `${wrong.order} 还原成 ${wrong.read}` };
}
export const judge = (key: LockKey): readonly Check[] => [growing(key), room(key), coprime(key), hidden(key), orders(key)];
