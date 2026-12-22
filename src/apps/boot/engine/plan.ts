import { DISK_TARGET, DOING, PC, runSystem, type JobSpec, type Saved, type SystemRun, type Way } from './system.ts';

/**
 * Three things at once: a long sum, a block of the disk, and somebody typing. The player decides who
 * brings in the words of each device, how long a program may run, and which registers are changed over.
 */
export const DAYS = 240;
export const FIRST = 5;
export const DISK_WORDS = 48;
export const DISK_EVERY = 12;
export const TEXT = 'HELLO WORLD';
export const WAYS: readonly Way[] = ['dma', 'irq', 'poll'];
export const WAY_NAME: Readonly<Record<Way, string>> = { dma: 'DMA', irq: '中断', poll: '轮询' };
/** Beats between two keys: a steady typist who hurries now and then. */
const PAUSES = [150, 330, 330, 240, 300, 330, 210, 330, 330, 270, 300, 330];
export const PRESSES: readonly { readonly at: number; readonly code: number }[] = [...TEXT, '\n'].reduce<{ at: number; code: number }[]>((all, ch, i) => [...all, { at: (all[i - 1]?.at ?? 0) + PAUSES[i], code: ch.charCodeAt(0) }], []);

/** What each press is called on the wall. */
export const KEY_NAMES: readonly string[] = [...TEXT.replace(' ', '␣'), '⏎'];

export const SLICES = [24, 48, 96, 144, 192, 240, 360, 480, 720, 960, 1440, 2880] as const;
/** Room enough for a system that keeps every register, as a real one must, but only with a well chosen time slice. */
export const LIMIT_BEATS = 5200;
/** A run is cut off here: something is wrong with it anyway. */
const CUT = 9000;

export interface Plan {
  readonly disk: Way;
  readonly keys: Way;
  readonly slice: number;
  readonly saves: readonly Saved[];
}

const CALC = `.org 0x100
calc:
  MOVI R1, 0
  MOVI R2, ${FIRST}
  MOVI R3, 1
  MOVI R4, ${DAYS}
  MOVI R5, 1
calcLoop:
  ADD R1, R1, R2
  ADD R2, R2, R3
  SUB R4, R4, R5
  JNZ calcLoop
  ST R1, [0x600]
  HLT`;

/** Shows the keys. Between two keys it has nothing to do and hands the processor on. */
const SHOW: Readonly<Record<Way, string>> = {
  poll: `.org 0x140
show:
  LD R1, [0x7F8]
  MOVI R2, 1
  CMP R1, R2
  JNZ showGive
  LD R3, [0x7F9]
  ST R3, [0xE01]
  MOVI R4, 10
  SUB R5, R3, R4
  JNZ show
  HLT
showGive:
  NOP
  JMP show`,
  irq: `.org 0x140
show:
  LD R1, [0x64F]
  LD R2, [0x64E]
  CMP R1, R2
  JZ showGive
  MOVI R5, 3
  AND R4, R1, R5
  LDR R3, [R4 + 0x640]
  ST R3, [0xE01]
  MOVI R5, 1
  ADD R1, R1, R5
  ST R1, [0x64F]
  MOVI R4, 10
  SUB R5, R3, R4
  JNZ show
  HLT
showGive:
  NOP
  JMP show`,
  dma: `.org 0x140
show:
  LD R1, [0x7FA]
  MOVI R2, 1
  CMP R1, R2
  JNZ showGive
  MOVI R1, 0
  ST R1, [0x7FA]
  MOVI R4, 0x650
  MOVI R5, 0x658
showNext:
  LDR R3, [R4]
  ST R3, [0xE01]
  ADD R4, R4, R2
  CMP R4, R5
  JL showNext
  JMP show
showGive:
  NOP
  JMP show`,
};

const READ: Readonly<Record<Way, string>> = {
  dma: `.org 0x180
read:
  MOVI R1, ${DISK_TARGET}
  ST R1, [0x7F2]
  MOVI R1, ${DISK_WORDS}
  ST R1, [0x7F3]
  MOVI R1, 1
  ST R1, [0x7F4]
  HLT`,
  irq: `.org 0x180
read:
  MOVI R1, ${DISK_TARGET}
  ST R1, [0x7F2]
  MOVI R1, 2
  ST R1, [0x7F4]
  HLT`,
  poll: `.org 0x180
read:
  MOVI R1, 3
  ST R1, [0x7F4]
  MOVI R1, ${DISK_TARGET}
  MOVI R2, ${DISK_TARGET + DISK_WORDS}
  MOVI R4, 1
readAsk:
  LD R3, [0x7F0]
  CMP R3, R4
  JNZ readAsk
  LD R5, [0x7F1]
  STR R5, [R1]
  ADD R1, R1, R4
  CMP R1, R2
  JL readAsk
  HLT`,
};

export const DISK_BLOCK: readonly number[] = Array.from({ length: DISK_WORDS }, (_, i) => (0x2b5d + i * 0x1d37) & 0xffff);
export const JOBS: readonly JobSpec[] = [
  { name: '读硬盘', start: 'read' },
  { name: '算总数', start: 'calc' },
  { name: '显示打字', start: 'show', gives: 'showGive' },
];

/** What the sum must come to, computed by the same program with nobody to disturb it. */
let truth = 0;
export const rightSum = (): number => (truth ||= runSystem({ source: CALC, jobs: [{ name: '', start: 'calc' }], slice: Infinity, lists: [[]], limit: CUT }).memory[0x600]);
/** The last addition that program makes: the total before it, the day's number, the total after it. */
export function lastRound(): { readonly before: number; readonly day: number; readonly after: number } {
  const { frames, labels } = runSystem({ source: CALC, jobs: [{ name: '', start: 'calc' }], slice: Infinity, lists: [[]], limit: CUT, film: true });
  const i = frames.map((f) => f.pc).lastIndexOf(labels.calcLoop);
  return { before: frames[i - 1].regs[1], day: frames[i - 1].regs[2], after: frames[i].regs[1] };
}
/** Registers that at least one of the programs and routines works in. */
export const USED: readonly Saved[] = [PC, 1, 2, 3, 4, 5];

export interface PlanRun {
  readonly plan: Plan;
  readonly run: SystemRun;
  readonly beats: number;
  readonly sum: number | null;
  readonly text: string;
  readonly lost: number;
  /** Words of the block that are in memory where they belong. */
  readonly loaded: number;
  /** Beats spent putting registers away and bringing them back, and in the interrupt routines. */
  readonly overhead: number;
  readonly routine: number;
  /** Beats the program that reads the disk had the processor for itself. */
  readonly asking: number;
  readonly checks: { readonly sum: boolean; readonly disk: boolean; readonly keys: boolean; readonly beats: boolean };
}

const kept = new Map<string, PlanRun>();
export function runPlan(plan: Plan): PlanRun {
  const saves = [...plan.saves].sort((a, b) => a - b);
  const id = `${plan.disk}/${plan.keys}/${plan.slice}/${saves.join()}`;
  let r = kept.get(id);
  if (r) return r;
  const run = runSystem({ source: `${CALC}\n${SHOW[plan.keys]}\n${READ[plan.disk]}`, jobs: JOBS, slice: plan.slice, lists: [saves], disk: { words: DISK_BLOCK, every: DISK_EVERY }, keys: { presses: PRESSES, way: plan.keys }, limit: CUT });
  let overhead = 0, routine = 0, asking = 0;
  for (const d of run.doing) {
    if (d === DOING.save || d === DOING.load) overhead += 1;
    else if (d >= DOING.keyIn && d < DOING.idle) routine += 1;
    else if (d === 0) asking += 1;
  }
  const text = run.shown.map((s) => String.fromCharCode(s.code)).join('');
  const loaded = DISK_BLOCK.filter((w, i) => run.memory[DISK_TARGET + i] === w).length;
  const sum = run.finished[1] === null && run.memory[0x600] === 0 ? null : run.memory[0x600];
  r = {
    plan, run, beats: run.beats, sum, text, lost: PRESSES.length - text.length, loaded, overhead, routine, asking,
    checks: { sum: sum === rightSum(), disk: loaded === DISK_WORDS, keys: text === `${TEXT}\n`, beats: run.end === 'done' && run.beats <= LIMIT_BEATS },
  };
  if (kept.size > 60) kept.clear();
  kept.set(id, r);
  return r;
}
