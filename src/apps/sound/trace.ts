import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { mix, MIX_RATE, tracksOf } from './engine/mix.ts';
import { sampleOf, type SoundState } from './model.ts';

/**
 * One sample of the mix, added for real: each track times its fader, then the sum. It is the
 * sample marked on the screen of the mixer.
 * Two shifts at the end keep the low eight bits, which is where the crack comes from.
 */
export function trace(s: SoundState): AppTrace | null {
  // a fader that is down leaves nothing worth adding
  const a = s.levels.a || 1, b = s.levels.b || 1;
  const m = mix(a, b, 'wrap'), at = sampleOf({ ...s, levels: { a, b } });
  const sum = m.a[at] + m.b[at];
  const { a: low, b: high } = tracksOf();
  const program = `MOVI R1, ${low[at]}\nMOVI R2, ${a}\nMUL R3, R1, R2\nMOVI R4, ${high[at]}\nMOVI R5, ${b}\nMUL R6, R4, R5\nADD R7, R3, R6\nSHL R1, R7, 8\nSAR R1, R1, 8\nOUT R1\nHLT`;
  const machine = createMachine(assemble(program));
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const line of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text: line, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  const left = toI16(machine.regs[1]);
  return {
    lead: `把两段声音混在一起，每秒要这样加 ${MIX_RATE.toLocaleString('en-US')} 次。这是第 ${(at + 1).toLocaleString('en-US')} 个样本：两轨各乘以推子的倍数，再相加。${
      left === sum ? '和放得进 8 位，所以听起来正常。' : `正确的和是 ${sum}，可是 8 位${sum > 0 ? '最高只到 127' : '最低只到 -128'}。最后两条移位只留低 8 位，它就成了 ${left}，这就是一声爆音。`
    }`,
    note: `一分钟的声音要做 ${(MIX_RATE * 60) / 10_000} 万次这样的加法。只看其中一次。`,
    terms: [
      { name: '低音轨的样本', value: low[at] },
      { name: '低音推子', value: a },
      { name: '高音轨的样本', value: high[at] },
      { name: '高音推子', value: b },
    ],
    program,
    steps,
    add: { a: machine.regs[3], b: machine.regs[6], sum: machine.regs[7] },
  };
}
