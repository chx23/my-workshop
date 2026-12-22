import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { hex, RIGHT, SECTOR_WORDS, SECTORS } from './engine/load.ts';
import { DAYS, lastRound, runPlan } from './engine/plan.ts';
import { BLOCK_WORDS } from './engine/race.ts';
import { answers, lastSum, SWAP_REGS, takeTurns } from './engine/swap.ts';
import { DISK_TARGET } from './engine/system.ts';
import { haulOf, regName, swapOf, thousands, type BootState } from './model.ts';

/** Additions and subtractions in one round of the program that works out the sum in the third act. */
export const PER_ROUND = 3;

type Terms = readonly [name: string, value: number][];
type Sum = Pick<AppTrace, 'lead' | 'note'> & { readonly terms: Terms };

/** First act. Where the last block goes: the bootstrap has to work that out for every block it moves. */
function address(s: BootState): Sum {
  const own = haulOf(s), h = own ?? RIGHT, k = h.count - 1, at = h.to + k * SECTOR_WORDS;
  return {
    lead: `${own ? '你搬的最后一块' : '引导程序搬的最后一块'}是「${SECTORS[h.first + k].label}」。它前面已经放了 ${k} 块，每块 ${SECTOR_WORDS} 个字，所以要从起点 ${h.to}（${hex(h.to)}）往后数，放到第 ${at} 格（${hex(at)}）。`,
    note: `${own ? `这一局搬了 ${h.count} 块，这样的地址就算了 ${h.count} 次` : `内核一共 ${h.count} 块，这样的地址要算 ${h.count} 次`}。第三幕算总数的程序更忙：每圈 ${PER_ROUND} 次加减，${DAYS} 圈一共 ${thousands(PER_ROUND * DAYS)} 次。`,
    terms: [['前面有几块', k], ['每块几个字', SECTOR_WORDS], ['起点地址', h.to], ['起点算一次', 1]],
  };
}
/** Second act, the race: the processor counts the address on by one for every word it carries itself. */
function nextWord(): Sum {
  const before = DISK_TARGET + BLOCK_WORDS - 2;
  return {
    lead: `CPU 自己搬的时候，每搬完一个字，就把地址加 1。搬完第 ${BLOCK_WORDS - 1} 个字，地址是 ${before}（${hex(before)}）。再加 1，得到 ${before + 1}（${hex(before + 1)}），第 ${BLOCK_WORDS} 个字就放进这一格。`,
    note: `搬 ${BLOCK_WORDS} 个字，这样的加法要做 ${BLOCK_WORDS} 次。交给 DMA，控制器自己往后数，CPU 一次也不用做。`,
    terms: [['刚才的地址', before], ['算一次', 1], ['往后一格', 1], ['算一次', 1]],
  };
}
/** Second act, two programs by turns: the last addition of the first one, in the run on show. */
function turns(s: BootState): Sum {
  const r = swapOf(s) ?? takeTurns(SWAP_REGS), { total, next, sum } = lastSum(r), left = s.ran !== null && s.ran !== 'none' ? s.ran : null;
  return {
    lead: `甲在算 1 加到 10，每圈把 R2 加进 R1。${left === null ? '' : `这一次漏存了 ${regName(left)}。`}最后一圈，R1 里是 ${thousands(total)}，R2 里是 ${thousands(next)}，加完得到 ${thousands(sum)}。${sum === answers()[0] ? (left === null ? '甲的值都存好、取回来了，所以没有错。' : r.right[1] ? '这个寄存器两个程序都没用，所以没有错。' : '甲这边没有错，算错的是乙。') : `本来该是 ${answers()[0]}：换回来的时候，有一个寄存器里已经不是甲自己的值。`}`,
    note: '加法器只管把两个寄存器加起来。里面是谁的值，它不知道，所以漏存了也不会报错。',
    terms: [['R1，前面几圈的和', total], ['算一次', 1], ['R2，这一圈的数', next], ['算一次', 1]],
  };
}
/** Third act: the last round of the long sum. */
function total(s: BootState): Sum {
  const { before, day, after } = lastRound(), { checks } = runPlan(s.plan);
  return {
    lead: `「算总数」每圈把这一圈的数加进总数。前 ${DAYS - 1} 圈加到 ${thousands(before)}，最后一圈再加 ${thousands(day)}，得到 ${thousands(after)}。${checks.sum ? '中间换过很多次程序，这个数也没有错。' : '你的安排现在得不到这个数，先看看判题怎么说。'}`,
    note: `每圈 ${PER_ROUND} 次加减，${DAYS} 圈一共 ${thousands(PER_ROUND * DAYS)} 次。`,
    terms: [[`前 ${DAYS - 1} 圈的总数`, before], ['算一次', 1], ['最后一圈的数', day], ['算一次', 1]],
  };
}

/** One addition of the act the player is in, on the course machine. */
export function trace(s: BootState): AppTrace | null {
  const { lead, note, terms } = s.act === 'build' ? total(s) : s.act !== 'inspect' ? address(s) : s.probe === 'mover' ? nextWord() : turns(s);
  const [x1, w1, x2, w2] = terms.map(([, value]) => value);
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
