import type { AppTrace } from '../../platform/apps.ts';
import { bucketOf } from '../../worlds/algo/engine/hashing.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { SECTORS, sectorOf, trackOf } from './engine/drive.ts';
import type { Plan } from './engine/files.ts';
import { ASKED } from './engine/job.ts';
import { PEOPLE, PER_BLOCK, personOf } from './engine/people.ts';
import { survey } from './engine/survey.ts';
import { planOf, SOUGHT, SPAN, type DiskState } from './model.ts';

function run(program: string) {
  const machine = createMachine(assemble(program));
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const text of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  return { machine, steps };
}

/** Block number = a × 10 + b, as the processor does it. */
function count(a: number, b: number) {
  const program = `MOVI R1, ${a}\nMOVI R2, ${SECTORS}\nMUL R3, R1, R2\nMOVI R4, ${b}\nMOVI R5, 1\nMUL R6, R4, R5\nADD R7, R3, R6\nOUT R7\nHLT`;
  const { machine, steps } = run(program);
  return { program, steps, add: { a: machine.regs[3], b: machine.regs[6], sum: machine.regs[7] } };
}

/** Where the last block of the first act lies: track times ten, plus the sector. */
function address(s: DiskState): AppTrace | null {
  const last = s.lines[s.lines.length - 1];
  if (!last) return null;
  const track = trackOf(last.op.block), sector = sectorOf(last.op.block);
  return {
    lead: `你把磁头拨到第 ${track} 道，等到第 ${sector} 扇区。要知道这是盘上的第几块，机器做一次乘法和一次加法：前面每道 ${SECTORS} 块，再往后数 ${sector} 块。`,
    note: '磁盘每读一块，都要先把块号换成磁道和扇区。这是反过来算一遍，用来核对。',
    terms: [
      { name: '磁道', value: track },
      { name: '每道几块', value: SECTORS },
      { name: '扇区', value: sector },
      { name: '每个扇区一块', value: 1 },
    ],
    ...count(track, sector),
  };
}

/** Where a sorted file keeps somebody: the start of the file, plus the blocks before the right one. */
function place(id: number, plan: Plan): AppTrace {
  const on = Math.floor(PEOPLE.findIndex((p) => p.id === id) / PER_BLOCK);
  return {
    lead: `主文件从第 ${plan.main} 道开始放，${personOf(id)!.name}在文件里的第 ${on} 块（从 0 数起）。这条记录在盘上第几块，就是起点加上这个数。起点是磁道乘以每道的块数。`,
    note: '每次读文件里的一块，都要先这样算出它在盘上的位置。',
    terms: [
      { name: '起始磁道', value: plan.main },
      { name: '每道几块', value: SECTORS },
      { name: '往后第几块', value: on },
      { name: '一次一块', value: 1 },
    ],
    ...count(plan.main, on),
  };
}

/** The bucket of the person last looked for: what is left of the number once the divisor is taken out as often as it goes. */
function remainder(id: number, { buckets }: Plan): AppTrace {
  const times = Math.floor(id / buckets), name = personOf(id)!.name;
  const program = `MOVI R1, ${id}\nMOVI R2, ${buckets}\nDIV R3, R1, R2\nMOVI R4, -1\nMUL R5, R3, R4\nMUL R6, R2, R5\nADD R7, R1, R6\nOUT R7\nHLT`;
  const { machine, steps } = run(program);
  return {
    lead: `${name}的学号是 ${id}，哈希文件分 ${buckets} 个桶。机器先除，知道 ${id} 里有 ${times} 个 ${buckets}，再把它们减掉，剩下的 ${bucketOf(id, buckets)} 就是桶号。减法也是加法：加上一个负数。`,
    note: '哈希文件每查一个人，只做一次这样的计算，就知道该去读哪一块。',
    terms: [
      { name: '学号', value: id },
      { name: '取一次', value: 1 },
      { name: '桶数', value: buckets },
      { name: '减掉几个', value: -times },
    ],
    program,
    steps,
    add: { a: machine.regs[1], b: machine.regs[6], sum: machine.regs[7] },
  };
}

/** Whoever the machine in front of the player looked for last. A range begins with its first number. */
const lookedFor = (s: DiskState, plan: Plan) => (s.last ? s.last.id : s.probe === 'buckets' ? survey(plan).worst : s.probe === 'range' ? SPAN[0] : SOUGHT[Math.max(0, s.sought - 1) % SOUGHT.length]);

export function trace(s: DiskState): AppTrace | null {
  if (s.act === 'play') return address(s);
  const building = s.act === 'build';
  const plan = building ? s.plan : planOf(s, s.last?.org ?? 'hash');
  const id = building ? ASKED[0] : lookedFor(s, plan);
  return plan.org === 'hash' ? remainder(id, plan) : place(id, plan);
}
