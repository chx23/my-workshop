import { endOf, MS, TURN, type Op } from '../engine/drive.ts';
import type { Part, Run } from '../model.ts';

/**
 * The disk's clock, slowed down until an eye can follow it. The picture never makes up a position:
 * arm and platter are drawn where the recorded operations put them at this moment of disk time.
 */
export const IDLE_SLOW = 200;
const SLOW = [200, 100, 50, 20, 10, 5, 2] as const;
/** No run takes longer to watch than this many seconds, however long it was for the disk. */
const PATIENCE = 8;

const unitsOf = (parts: readonly Part[]) => parts.reduce((s, p) => s + (p.ops.length ? endOf(p.ops[p.ops.length - 1]) - p.ops[0].start : 0), 0);
export function slowOf(run: Pick<Run, 'parts'>): number {
  const ms = unitsOf(run.parts) / MS;
  return SLOW.find((k) => (ms * k) / 1000 <= PATIENCE) ?? SLOW[SLOW.length - 1];
}

export interface Moment {
  readonly part: number;
  /** Operation in progress; -1 while the arm goes back to where the next part starts. */
  readonly op: number;
  readonly time: number;
  /** 0…1 on the way from one part to the next. */
  readonly lead: number;
}
interface Leg {
  readonly from: number;
  readonly lead: number;
  readonly to: number;
  /** Disk time the lead turns through. */
  readonly spin: number;
}
export interface Film {
  readonly run: Run;
  readonly slow: number;
  readonly legs: readonly Leg[];
  readonly seconds: number;
}

/** The first part starts as soon as the platter stands right; between parts the disk is laid out anew. */
const CHANGE = 0.8, CATCH_UP = 0.3, REST = 0.45;
export function film(run: Run, shown: number): Film {
  const slow = slowOf(run);
  let at = 0, phase = shown;
  const legs = run.parts.map((p, i): Leg => {
    const start = p.ops[0].start, end = endOf(p.ops[p.ops.length - 1]);
    let spin = (((start - phase) % TURN) + TURN) % TURN;
    // the action is a frame or two behind the picture: that is not worth a whole turn
    if (!i && spin > TURN * 0.8) spin = 0;
    const lead = i ? CHANGE : (CATCH_UP * spin) / TURN;
    if (i) spin += TURN;
    const from = at + lead, to = from + ((end - start) / MS / 1000) * slow;
    at = to + (run.parts.length > 1 ? REST : 0);
    phase = end;
    return { from, lead, to, spin };
  });
  return { run, slow, legs, seconds: at };
}
/** Longest a run can take to watch, whatever the platter was doing before. */
export const secondsOf = (run: Run): number => film(run, run.parts[0].ops[0].start + TURN * 0.8).seconds + 0.02;

export function momentAt(f: Film, seconds: number): Moment {
  let part = f.legs.findIndex((l) => seconds < l.to + REST);
  if (part < 0) part = f.legs.length - 1;
  const leg = f.legs[part], { ops } = f.run.parts[part];
  const start = ops[0].start, end = endOf(ops[ops.length - 1]);
  if (seconds < leg.from) {
    const lead = leg.lead ? 1 - (leg.from - seconds) / leg.lead : 1;
    return { part, op: -1, time: start - leg.spin * (1 - lead), lead };
  }
  const time = Math.min(end, start + ((seconds - leg.from) * 1000 * MS) / f.slow);
  let lo = 0, hi = ops.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (endOf(ops[mid]) <= time) lo = mid + 1;
    else hi = mid;
  }
  return { part, op: lo, time, lead: 1 };
}

const ease = (u: number) => u * u * (3 - 2 * u);
/** Track of the head, between two tracks while it moves. */
export function trackAt(op: Op, time: number): number {
  const to = Math.floor(op.block / 10);
  return op.seek ? op.from + (to - op.from) * ease(Math.max(0, Math.min(1, (time - op.start) / op.seek))) : to;
}
export type Stage = 'seek' | 'wait' | 'transfer' | 'done';
export const stageAt = (op: Op, time: number): Stage => (time < op.start + op.seek ? 'seek' : time < op.start + op.seek + op.wait ? 'wait' : time < endOf(op) ? 'transfer' : 'done');

/** One clock for the whole page: the scene draws it, the strip asks it for the time. */
class Clock {
  /** Disk time of the picture. */
  shown = 0;
  film: Film | null = null;
  moment: Moment | null = null;
  private began = 0;
  private rate = 0;

  /** Starts the film of a run and says how many seconds it takes. */
  play(run: Run): number {
    this.film = film(run, this.shown);
    this.began = performance.now();
    this.moment = momentAt(this.film, 0);
    return this.film.seconds;
  }
  stop(at: number): void {
    this.film = null;
    this.moment = null;
    this.shown = at;
  }
  /** Turns the platter on by one frame of the screen. */
  frame(dt: number, still: boolean): void {
    const before = this.shown;
    if (this.film) {
      this.moment = momentAt(this.film, (performance.now() - this.began) / 1000);
      this.shown = this.moment.time;
    } else if (!still) this.shown += (Math.min(dt, 0.1) * 1000 * MS) / IDLE_SLOW;
    // a jump back in time is a change of scene, not a fast platter
    this.rate = dt > 0 && this.shown >= before ? (this.shown - before) / TURN : 0;
  }
  /** Turns of the platter in the last frame. Above a fifth or so an eye sees a blur. */
  get turned(): number {
    return this.rate;
  }
  get slow(): number {
    return this.film?.slow ?? IDLE_SLOW;
  }
}
export const clock = new Clock();
