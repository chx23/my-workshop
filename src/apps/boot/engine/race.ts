import { BUS, DISK_TARGET, DOING, PC, runSystem, type SystemRun, type Way } from './system.ts';

/**
 * The same block of the disk, brought to memory twice: once word by word through the processor, once
 * by the controller itself (DMA, Chap02 p63). In both runs the processor also has a sum to finish.
 */
export const BLOCK_WORDS = 16;
/** Fetch, decode, execute: what one instruction takes on the course machine. */
export const BEATS_EACH = 3;
export const WORD_EVERY = 8;
/** Something to recognise in memory afterwards: sixteen different words. */
export const BLOCK: readonly number[] = Array.from({ length: BLOCK_WORDS }, (_, i) => (0x1234 + i * 0x0fed) & 0xffff);
export const SUM_TO = 40;

const SUM = `calc:
  MOVI R1, 0
  MOVI R2, ${SUM_TO}
  MOVI R3, 1
calcLoop:
  ADD R1, R1, R2
  SUB R2, R2, R3
  JNZ calcLoop
  ST R1, [0x600]
  HLT`;
const BY_HAND = `.org 0x100
main:
  MOVI R1, ${DISK_TARGET}
  MOVI R2, ${DISK_TARGET + BLOCK_WORDS}
  MOVI R4, 1
  MOVI R5, 0
  MOVI R3, 3
  ST R3, [0x7F4]
ask:
  LD R3, [0x7F0]
  CMP R3, R5
  JZ ask
  LD R3, [0x7F1]
  STR R3, [R1]
  ADD R1, R1, R4
  CMP R1, R2
  JL ask
${SUM}`;
const BY_DMA = `.org 0x100
main:
  MOVI R1, ${DISK_TARGET}
  ST R1, [0x7F2]
  MOVI R1, ${BLOCK_WORDS}
  ST R1, [0x7F3]
  MOVI R1, 1
  ST R1, [0x7F4]
${SUM}`;

export type Mover = Extract<Way, 'poll' | 'dma'>;
export interface Lane {
  readonly run: SystemRun;
  /** Beats the processor gave to the block: orders, copying, waiting for the bus, the final report. */
  readonly spent: number;
  readonly waited: number;
  /** Beats until block and sum are both done. */
  readonly total: number;
  /** Beat at which the last word was in memory. */
  readonly landed: number;
  readonly sum: number;
  /** Per beat: is the processor busy with the block? */
  readonly moving: Uint8Array;
  /** Bus beats that carried a word of the block. */
  readonly carried: number;
}

const lanes = new Map<Mover, Lane>();
export function laneOf(way: Mover): Lane {
  let lane = lanes.get(way);
  if (lane) return lane;
  const run = runSystem({ source: way === 'dma' ? BY_DMA : BY_HAND, jobs: [{ name: 'main', start: 'main' }], slice: Infinity, lists: [[PC, 1]], disk: { words: BLOCK, every: WORD_EVERY }, limit: 4000 });
  const calc = run.labels.calc;
  const moving = new Uint8Array(run.beats + 1);
  let spent = 0, waited = 0;
  for (let t = 1; t <= run.beats; t += 1) {
    const d = run.doing[t];
    if (d === DOING.idle) continue;
    if (d !== 0 || run.at[t] < calc || run.waits[t]) {
      moving[t] = 1;
      spent += 1;
    }
    waited += run.waits[t];
  }
  let carried = 0;
  for (let t = 1; t <= run.beats; t += 1) if (run.bus[t] === BUS.disk) carried += 1;
  // by hand every word crosses twice: controller to processor, processor to memory
  if (way === 'poll') carried = 2 * BLOCK_WORDS;
  lane = { run, spent, waited, total: run.beats, landed: run.words[run.words.length - 1], sum: run.memory[0x600], moving, carried };
  lanes.set(way, lane);
  return lane;
}

/** The beat both cards have reached at `k` (0…1) of the show: slowly at first, so the single words can be followed. */
export function beatAt(k: number, total: number): number {
  const slow = 78, part = 0.32;
  return k < part ? (slow * k) / part : slow + (total - slow) * ((k - part) / (1 - part)) ** 1.35;
}
/** What the processor of one card is doing in a beat. */
export type Doing = 'move' | 'wait' | 'calc' | 'rest';
export function doingAt(lane: Lane, beat: number): Doing {
  const t = Math.round(beat), { run } = lane;
  if (t < 1 || t > run.beats || run.doing[t] === DOING.idle) return 'rest';
  return run.waits[t] ? 'wait' : lane.moving[t] ? 'move' : 'calc';
}
/** Rounds of the sum finished by each beat. */
export function roundsAt(lane: Lane, beat: number): number {
  const { run } = lane, first = run.labels.calcLoop;
  let n = 0;
  for (let t = 1; t <= Math.min(run.beats, beat); t += 1) if (run.doing[t] === 0 && run.at[t] === first && run.at[t - 1] !== first) n += 1;
  return n;
}
