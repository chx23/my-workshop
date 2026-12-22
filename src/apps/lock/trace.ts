import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { bitsOf, show, weigh, type LockKey } from './engine/knapsack.ts';
import { tryAll, waysOf } from './engine/search.ts';
import { BACK, benchKey, INSIDE, OUTSIDE, OVERHEARD, queue, rackWeights, ROUND, RULE_LOAD, type LockState } from './model.ts';

type Sum = Pick<AppTrace, 'lead' | 'note'> & { readonly terms: readonly [name: string, value: number][] };

/** First act. One turn of the private dial: the number from outside times three, minus whole rounds of the dial. */
function dial(s: LockState): Sum {
  const totals = queue(s).map((g) => weigh(OUTSIDE, g)), n = totals.length;
  // a group of zeros weighs nothing and turns nothing
  const total = totals.find((t) => t * BACK >= ROUND) ?? totals.find(Boolean) ?? weigh(OUTSIDE, [1, 1, 1, 1]);
  const product = total * BACK, rounds = Math.floor(product / ROUND);
  return {
    lead: `门里的转盘转这一下，算的就是这个：${total} 乘 ${BACK} 得 ${product}，里面有 ${rounds} 个整圈，每圈 ${ROUND}。去掉整圈，剩下 ${product - rounds * ROUND}，正好是私有砝码要称的重量。`,
    note: `你的消息锁成了 ${n} 个数，打开它要这样算 ${n} 次。门外的人只能把 ${waysOf(INSIDE.length)} 种放法一种一种加，最多要试 ${n} × ${waysOf(INSIDE.length)} = ${n * waysOf(INSIDE.length)} 种。`,
    terms: [['投进来的数', total], ['私钥盘的乘数', BACK], ['一整圈', ROUND], ['去掉几圈', 0 - rounds]],
  };
}
/** Second act, outside: the last weight of the pattern that fits what was overheard. */
function attempt(s: LockState): Sum {
  const { weights, goal } = OVERHEARD[s.bag], hit = bitsOf(tryAll(weights, goal).hits[0], weights.length), last = hit.lastIndexOf(1);
  const before = weigh(weights, hit.map((b, i) => (i < last ? b : 0)));
  return {
    lead: `机器试到 ${show(hit)} 这一种时，前面几个砝码一共重 ${before}。再放上最后一个 ${weights[last]}，得到 ${before + weights[last]}，和偷听到的总重一样。`,
    note: '每多一个砝码，要试的放法多一倍，这样的加法也多一倍。砝码一多，再快的机器也加不完。',
    terms: [['前面几个的重量', before], ['算一次', 1], ['最后放上去的', weights[last]], ['算一次', 1]],
  };
}
/** Second act, inside: the first weight the rule leaves on the pan, taken off what is still to be filled. */
function rule(s: LockState): Sum {
  const load = RULE_LOAD[s.rack], first = Math.max(...rackWeights(s.rack).filter((w) => w <= load)), left = load - first;
  return {
    lead: `要称出 ${load}，最重的 ${first} 放得下，就留下。${load} 减 ${first} 剩 ${left}，再看下一个砝码放不放得下。减去 ${first}，机器做的是加上 ${-first}。`,
    note: s.rack === 'private' ? `门里的人一个砝码只看一眼，最多减 ${INSIDE.length} 次就有答案。门外的人要试 ${waysOf(INSIDE.length)} 种。` : `换成公开的砝码，减法照样对，可是剩下的 ${left} 谁也填不上。算得没有错，是这个办法只对私有砝码管用。`,
    terms: [['要称出的重量', load], ['算一次', 1], ['留下的砝码', first], ['减去一次', -1]],
  };
}
/** Where the public weight of the heaviest private one comes from, for the key on the bench. */
function cut(key: LockKey, note: string): Sum {
  const w = Math.max(...key.weights), product = w * key.multiplier, rounds = Math.floor(product / key.modulus);
  return {
    lead: `挂到门外的砝码是这样算出来的：私有的 ${w} 乘 ${key.multiplier} 得 ${product}，里面有 ${rounds} 个整圈，每圈 ${key.modulus}。去掉整圈，剩下 ${product - rounds * key.modulus}，就挂出去。`,
    note,
    terms: [['私有砝码', w], ['乘数', key.multiplier], ['一整圈', key.modulus], ['去掉几圈', 0 - rounds]],
  };
}

const sumOf = (s: LockState): Sum =>
  s.act === 'build'
    ? cut(s.choice, `${s.choice.weights.length} 个砝码各算一次，一把锁就配好了。门里开锁也是先乘、再去掉整圈，只是换了一个乘数。`)
    : s.act !== 'inspect'
      ? dial(s)
      : s.probe === 'guess'
        ? attempt(s)
        : s.probe === 'rule'
          ? rule(s)
          : cut(benchKey(s), '模数换一个数，四个砝码都要重算。和乘数有公因数时，机器算得一样快，也不报错，只是锁已经坏了。');

/** One multiply and add of the act the player is in, on the course machine. */
export function trace(s: LockState): AppTrace | null {
  const { lead, note, terms } = sumOf(s), [x1, w1, x2, w2] = terms.map(([, value]) => value);
  const program = `MOVI R1, ${x1}\nMOVI R2, ${w1}\nMUL R3, R1, R2\nMOVI R4, ${x2}\nMOVI R5, ${w2}\nMUL R6, R4, R5\nADD R7, R3, R6\nOUT R7\nHLT`;
  const machine = createMachine(assemble(program));
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const line of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text: line, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  return { lead, note, terms: terms.map(([name, value]) => ({ name, value })), program, steps, add: { a: machine.regs[3], b: machine.regs[6], sum: machine.regs[7] } };
}
