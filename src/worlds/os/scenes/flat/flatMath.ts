import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { allDone, canStep, initialState, replay, step, type ExecState, type System } from '../../engine/interleave.ts';
import { breadSystem } from '../../engine/programs.ts';
import { ROOMMATES, type O05State } from '../../levels/O05.runtime.ts';

/** Lets everyone finish. Whoever moved last goes on if they can, otherwise the next one in turn. */
export function finishRun(sys: System, start: readonly number[], limit = 200): number[] {
  const out = [...start];
  let s = replay(sys, out).final;
  let p = out.at(-1) ?? 0;
  while (!allDone(sys, s) && out.length < limit) {
    const n = sys.programs.length;
    const next = Array.from({ length: n }, (_, k) => (p + k) % n).find((q) => canStep(sys, s, q));
    if (next === undefined) break;
    out.push(next);
    s = step(sys, s, next)!;
    p = next;
  }
  return out;
}

/** The run with the lock: the player's own if they pushed one, else theirs of round one with a lock added. */
export function lockedRun(b: O05State): number[] {
  const mine = b.plan === 5 ? b.trial : [];
  return finishRun(breadSystem(5), mine.length ? mine : b.schedule.slice(0, 1));
}

/** Who really got the key, in that order. */
export function holdersOf(sys: System, schedule: readonly number[]): number[] {
  const { states } = replay(sys, schedule);
  return schedule.filter((p, k) => states[k + 1] && sys.programs[p].code[states[k].pcs[p]].op === 'acquire');
}
export const holderNames = (b: O05State): string[] => holdersOf(breadSystem(5), lockedRun(b)).map((p) => ROOMMATES[p]);

export interface Run {
  readonly sys: System;
  readonly schedule: readonly number[];
  readonly states: readonly ExecState[];
  /** Asks this person to go next. */
  readonly push: (p: number) => void;
}

/**
 * A household that keeps going by itself once the rules are right. `choose` says who moves next;
 * when everyone is done the round starts again.
 */
export function useHousehold(sys: System, on: boolean, choose: (s: ExecState, k: number) => number | null, secs: (s: ExecState, p: number) => number, first: readonly number[] = []): Run {
  const [schedule, setSchedule] = useState<readonly number[]>(first);
  const states = useMemo(() => replay(sys, schedule).states, [sys, schedule]);
  const s = states[states.length - 1] ?? initialState(sys);
  const wait = useRef(0.8);
  const add = (p: number) => {
    wait.current = secs(s, p) + 0.12;
    setSchedule((old) => [...old, p]);
  };
  useFrame((_, dt) => {
    if (!on || stageBridge.motionReduced()) return;
    wait.current -= Math.min(dt, 0.05);
    if (wait.current > 0) return;
    if (allDone(sys, s)) {
      wait.current = 1.4;
      return setSchedule([]);
    }
    const p = choose(s, schedule.length);
    if (p !== null && canStep(sys, s, p)) add(p);
    else wait.current = 0.3;
  });
  return { sys, schedule, states, push: (p) => canStep(sys, s, p) && add(p) };
}
