import type { PState } from '../../engine/process.ts';
import { longestTurnGap, type Segment, type SimResult } from '../../engine/scheduler.ts';
import { SECOND_US, SIM_FULL, SIM_IO, simTune, type O03State } from '../../levels/O03.runtime.ts';

/** Everything the clock room derives from the scheduler. No drawing here. */

const TAU = Math.PI * 2;

export interface DialView {
  readonly sim: SimResult;
  /** Simulated time of one lap of the hand. */
  readonly window: number;
  readonly unit: 'µs' | 'ms';
  /** Simulated time that passes in one second on the turntable. */
  readonly pace: number;
  readonly lap: string;
  /** Distance between two figures on the dial, and what they are divided by. */
  readonly mark: readonly [step: number, per: number, unit: string];
}

export function viewOf(s: O03State): DialView {
  if (s.round <= 1) return { sim: SIM_FULL, window: SECOND_US, unit: 'µs', pace: 20_000, lap: '一圈是 1 秒', mark: [100_000, 1000, '毫秒'] };
  if (s.round === 2) return { sim: SIM_IO, window: SIM_IO.makespan, unit: 'µs', pace: 1, lap: `一圈是 ${SIM_IO.makespan} 微秒`, mark: [2, 1, '微秒'] };
  const sim = simTune(s.quantum);
  return { sim, window: sim.makespan, unit: 'ms', pace: 20, lap: `一圈是 ${sim.makespan} 毫秒`, mark: [200, 1, '毫秒'] };
}

export interface Sector {
  readonly seg: Segment;
  readonly a0: number;
  readonly a1: number;
}

/** Sectors of the dial: true proportions, but every switch keeps at least a visible sliver. */
export function sectorsOf(sim: SimResult, window: number, sliver = 0.022): Sector[] {
  const cut = sim.segments.filter((g) => g.start < window).map((g) => ({ ...g, end: Math.min(g.end, window) }));
  const least = Math.min(sliver, (0.35 * TAU) / Math.max(1, cut.filter((g) => g.kind === 'switch').length));
  const raw = cut.map((g) => ((g.end - g.start) / window) * TAU);
  const shown = cut.map((g, i) => (g.kind === 'switch' ? Math.max(raw[i], least) : raw[i]));
  const extra = shown.reduce((a, b) => a + b, 0) - raw.reduce((a, b) => a + b, 0);
  const runs = cut.reduce((a, g, i) => a + (g.kind === 'switch' ? 0 : raw[i]), 0);
  const k = runs > 0 ? Math.max(0, (runs - extra) / runs) : 1;
  let a = 0;
  return cut.map((seg, i) => {
    const a0 = a;
    a += seg.kind === 'switch' ? shown[i] : raw[i] * k;
    return { seg, a0, a1: a };
  });
}

/** How many times wider than life the dial draws a switch. */
export function sliverZoom(sectors: readonly Sector[], window: number): number {
  const s = sectors.find((x) => x.seg.kind === 'switch');
  return s ? (s.a1 - s.a0) / (((s.seg.end - s.seg.start) / window) * TAU) : 1;
}

/** The angle of a moment on the dial. */
export function angleOf(sectors: readonly Sector[], t: number): number {
  const s = sectors.find((x) => t < x.seg.end) ?? sectors[sectors.length - 1];
  const f = Math.min(1, Math.max(0, (t - s.seg.start) / (s.seg.end - s.seg.start)));
  return s.a0 + f * (s.a1 - s.a0);
}

/** Even a 1 µs switch takes this long to show: the turntable has to turn. */
export const TURN_S = 0.24;

export interface Beat {
  readonly from: number;
  readonly to: number;
}
/** When each sector is played, in seconds. Slow motion, except that no switch is shorter than a turn. */
export function beatsOf(sectors: readonly Sector[], pace: number): Beat[] {
  let t = 0;
  return sectors.map(({ seg }) => {
    const from = t;
    const s = (seg.end - seg.start) / pace;
    t += seg.kind === 'switch' ? Math.max(TURN_S, s) : s;
    return { from, to: t };
  });
}

export function beatAt(beats: readonly Beat[], t: number, hint = 0): number {
  let i = beats[hint]?.from <= t ? hint : 0;
  while (i < beats.length - 1 && beats[i].to <= t) i += 1;
  return i;
}

/** What every process is doing during a segment, so its robot can act it out. */
export function statesDuring(sim: SimResult, seg: Segment): Record<string, PState> {
  const at = (seg.start + seg.end) / 2;
  return Object.fromEntries(
    sim.procs.map((p) => {
      if (seg.kind === 'run' && seg.pid === p.id) return [p.id, 'running'];
      if (at >= p.finish) return [p.id, 'terminated'];
      return [p.id, sim.io.some((g) => g.pid === p.id && g.start <= at && at < g.end) ? 'waiting' : 'ready'];
    })
  );
}

export const longestGap = (sim: SimResult) => Math.max(...Object.values(longestTurnGap(sim)));

export interface Bead {
  readonly pid: string;
  /** The unit of time spent waiting. */
  readonly t: number;
  /** Place in the pile over that unit. */
  readonly row: number;
}
/** One bead for every unit of time that a process stands in the ready queue. */
export function beadsOf(sim: SimResult): Bead[] {
  const out: Bead[] = [];
  for (let t = 0; t < sim.makespan; t += 1) {
    const on = sim.segments.find((g) => g.start <= t && t < g.end)?.pid;
    let row = 0;
    for (const p of sim.procs) if (p.arrival <= t && t < p.finish && p.id !== on) out.push({ pid: p.id, t, row: row++ });
  }
  return out;
}

/** The pieces of work on one shaft, in order. */
export const sleevesOf = (sim: SimResult) => sim.segments.flatMap((g) => (g.kind === 'run' && g.pid ? [{ pid: g.pid, start: g.start, end: g.end }] : []));

/** Seconds that a race takes on the shafts. The strip below waits as long before it tells the result. */
export const RACE_S = 5;

/** A clock train advances in ticks: a quick step, then rest. Returns whole and part ticks. */
export function ticked(t: number, period = 0.8): number {
  const n = Math.floor(t / period);
  const f = Math.min(1, (t / period - n) * 4);
  return n + f * f * (3 - 2 * f);
}
