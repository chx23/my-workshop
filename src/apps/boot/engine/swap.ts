import { PC, runSystem, type Saved, type SystemRun } from './system.ts';

/**
 * Two programs take turns on one processor (Chap03 p50, 51). Both work in R1 to R4, so whoever comes
 * second finds the other's values there unless they were changed over.
 */
export const SWAP_SOURCE = `.org 0x100
sumUp:
  MOVI R1, 0
  MOVI R2, 1
  MOVI R3, 9
  MOVI R4, 1
sumLoop:
  ADD R1, R1, R2
  ADD R2, R2, R4
  SUB R3, R3, R4
  JGE sumLoop
  ST R1, [0x600]
  HLT
.org 0x120
power:
  MOVI R1, 1
  MOVI R2, 3
  MOVI R3, 16
  MOVI R4, 2
powerLoop:
  MUL R1, R1, R2
  SUB R3, R3, R4
  JGE powerLoop
  ST R1, [0x601]
  HLT`;

export const JOBS = [
  { name: '甲', task: '从 1 加到 10', start: 'sumUp' },
  { name: '乙', task: '算 3 的 9 次方', start: 'power' },
] as const;
/** The registers on the table. R5 is there although neither program uses it. */
export const SWAP_REGS: readonly Saved[] = [PC, 1, 2, 3, 4, 5];
export const SWAP_SLICE = 36;
/** The first changes are done by the system, so both programs are half way when it is the player's turn. */
export const BY_SYSTEM = 2;
export const SWAP_LIMIT = 3000;

export interface SwapRun {
  readonly run: SystemRun;
  /** What each program left in memory, or null if it never got there. */
  readonly results: readonly (number | null)[];
  readonly right: readonly boolean[];
}

/** Each program alone on the machine: the answers everything else is measured against. */
export function alone(job: number): number {
  return runSystem({ source: SWAP_SOURCE, jobs: [JOBS[job]], slice: Infinity, lists: [[]], limit: SWAP_LIMIT }).memory[0x600 + job];
}
let truth: readonly number[] | null = null;
export const answers = (): readonly number[] => (truth ??= JOBS.map((_, j) => alone(j)));

/** The last addition the first program makes in a run: what its two registers held, and what came out. */
export function lastSum(r: SwapRun): { readonly total: number; readonly next: number; readonly sum: number } {
  const { frames, labels } = r.run;
  let i = frames.length - 1;
  while (frames[i].doing !== 0 || frames[i].pc !== labels.sumLoop || frames[i].regs[1] === frames[i - 1].regs[1]) i -= 1;
  return { total: frames[i - 1].regs[1], next: frames[i - 1].regs[2], sum: frames[i].regs[1] };
}

const kept = new Map<string, SwapRun>();
/** Both programs by turns. `list` holds from the player's change on. */
export function takeTurns(list: readonly Saved[], slice = SWAP_SLICE, bySystem = BY_SYSTEM): SwapRun {
  const key = `${[...list].sort((a, b) => a - b).join()}/${slice}/${bySystem}`;
  let r = kept.get(key);
  if (!r) {
    const run = runSystem({ source: SWAP_SOURCE, jobs: JOBS, slice, lists: [...Array<readonly Saved[]>(bySystem).fill(SWAP_REGS), list], limit: SWAP_LIMIT, film: true });
    const wrote = (j: number) => run.frames.some((f) => f.doing < 2 && f.pc === run.labels[JOBS[j].start] + (j ? 7 : 8));
    const results = JOBS.map((_, j) => (wrote(j) ? run.memory[0x600 + j] : null));
    kept.set(key, (r = { run, results, right: results.map((v, j) => v === answers()[j]) }));
  }
  return r;
}
