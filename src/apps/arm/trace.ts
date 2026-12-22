import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { READER_OPS, SIZE, SMALL_FIRST } from './engine/readers.ts';
import { inkFor, photo, type ArmState } from './model.ts';

/**
 * Two real products from the first layer of the small network, and their sum. They are chosen from
 * the player's own handwriting: the neuron that answers most, and the two pixels that move it most
 * while the sum still fits into sixteen bits.
 */
export function trace(s: ArmState): AppTrace | null {
  const digit = s.mine.findIndex(Boolean) + 1 || 5;
  const picture = photo(inkFor(s, digit));
  const bytes = Array.from(picture, (v) => Math.round(v * 255));
  let neuron = 0, best = -Infinity;
  for (let n = 0; n < 24; n += 1) {
    let sum = 0;
    for (let i = 0; i < bytes.length; i += 1) sum += bytes[i] * SMALL_FIRST.q[n * bytes.length + i];
    if (sum > best) (best = sum), (neuron = n);
  }
  const weight = (i: number) => SMALL_FIRST.q[neuron * bytes.length + i];
  const order = bytes.map((_, i) => i).sort((a, b) => Math.abs(bytes[b] * weight(b)) - Math.abs(bytes[a] * weight(a)));
  const first = order[0];
  const second = order.slice(1).find((i) => Math.abs(bytes[first] * weight(first) + bytes[i] * weight(i)) <= 32767 && Math.abs(bytes[i] * weight(i)) <= 32767 && weight(i) !== 0 && bytes[i] !== 0);
  if (second === undefined) return null;
  const program = `MOVI R1, ${bytes[first]}\nMOVI R2, ${weight(first)}\nMUL R3, R1, R2\nMOVI R4, ${bytes[second]}\nMOVI R5, ${weight(second)}\nMUL R6, R4, R5\nADD R7, R3, R6\nOUT R7\nHLT`;
  const built = assemble(program);
  const machine = createMachine(built);
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const line of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text: line, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  const [a, b] = [machine.regs[3], machine.regs[6]];
  return {
    note: `小网络认一个字要做 ${READER_OPS.small.toLocaleString('en-US')} 次这样的乘加。只看其中两次。`,
    lead: `${s.mine[digit - 1] ? '你写的' : '示例字'} ${digit} 里有两个像素，它们最能打动小网络第一层的第 ${neuron + 1} 个神经元。`,
    terms: [
      { name: '第一个像素的亮度', value: bytes[first] },
      { name: '它的权重', value: weight(first) },
      { name: '第二个像素的亮度', value: bytes[second] },
      { name: '它的权重', value: weight(second) },
    ],
    picture: { label: `你写的字被拍成 ${SIZE} 乘 ${SIZE} 个亮度，标出了用到的两个像素`, size: SIZE, values: Array.from(picture), marks: [first, second] },
    program,
    steps,
    add: { a, b, sum: machine.regs[7] },
  };
}
