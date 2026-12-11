import { stepV8, type V8State } from '../engine/v8.ts';
import { bubblesInEx, stageAt, type PipelineResult, type PipeStage } from '../engine/pipeline.ts';

/*
 * React-free helpers for the cpu scenes: frame-rate independent damping and the small
 * derivations the 3D views need (execution trail, assembly-line slots, bubble stations).
 */

/** Exponential approach: moves `x` toward `target`, `k` ≈ 1 / time constant. */
export function damp(x: number, target: number, k: number, dt: number): number {
  return x + (target - x) * (1 - Math.exp(-k * dt));
}

/**
 * One step of a damped spring (semi-implicit Euler). Returns the new [position, velocity].
 * `stiffness` ~ 120 and `damping` ~ 14 give a single soft overshoot — a "weighted" settle.
 */
export function springStep(x: number, v: number, target: number, stiffness: number, damping: number, dt: number): [number, number] {
  const h = Math.min(dt, 1 / 30);
  const nv = v + ((target - x) * stiffness - v * damping) * h;
  return [x + nv * h, nv];
}

/** Addresses of the instructions executed so far, in order, re-run from the round's boot state. */
export function executedPcs(boot: V8State, steps: number): number[] {
  const out: number[] = [];
  let m = boot;
  for (let i = 0; i < steps && !m.halted; i += 1) {
    out.push(m.pc);
    m = stepV8(m);
  }
  return out;
}

/** Where one instruction sits on the assembly line at a clock cycle. */
export interface LineSlot {
  /** Station index: 0 IF … 4 WB; -1 = not fetched yet, 5 = retired. */
  readonly station: number;
  /** Held in place by a hazard this cycle. */
  readonly stalled: boolean;
  /** Place in the fetch queue when several fetched instructions wait at IF (0 = oldest, at the station). */
  readonly queue: number;
}

const STATION: Record<PipeStage, number> = { IF: 0, ID: 1, EX: 2, MEM: 3, WB: 4 };

/** Station of every scheduled instruction at `cycle` (0 = before the first fetch). */
export function lineSlots(sched: PipelineResult, cycle: number): LineSlot[] {
  let waiting = 0;
  return sched.rows.map((row) => {
    if (cycle < row.fetch) return { station: -1, stalled: false, queue: 0 };
    if (cycle > row.wb) return { station: 5, stalled: false, queue: 0 };
    const st = stageAt(row, cycle);
    const station = st === 'stall' ? (cycle < row.idStart ? 0 : 1) : st ? STATION[st] : -1;
    const queue = station === 0 ? waiting++ : 0;
    return { station, stalled: st === 'stall', queue };
  });
}

/** Stations (2 EX, 3 MEM, 4 WB) that hold a bubble at `cycle`: a bubble enters EX and flows on. */
export function bubbleStations(sched: PipelineResult, cycle: number): number[] {
  const inEx = new Set(bubblesInEx(sched));
  const out: number[] = [];
  for (let s = 2; s <= 4; s += 1) if (inEx.has(cycle - (s - 2))) out.push(s);
  return out;
}
