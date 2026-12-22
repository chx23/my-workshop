import { useFrame } from '@react-three/fiber';
import { useRef, useState, type RefObject } from 'react';
import { sfx } from '../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { rateOf } from './layout.ts';
import { lengthOf, type VideoState } from '../model.ts';

export interface Roll {
  /** The picture in the gate right now: the running film moves faster than the page redraws. */
  readonly now: RefObject<number>;
  /** How many pictures of this run went through; the whole strip while the film stands still. */
  readonly passed: RefObject<number>;
  /** How far the reels have turned, in radians. */
  readonly turns: RefObject<number>;
}

/** Drives the film of one table. `order` is the sequence in which pictures pass the gate. */
export function useRoll(s: VideoState, active: boolean, order?: readonly number[]): Roll {
  const now = useRef(s.at), passed = useRef(Infinity), turns = useRef(0), clock = useRef({ run: null as number | null, t: 0 });
  const run = active ? s.run : null, length = lengthOf(s), rate = rateOf(s);
  useFrame((_, raw) => {
    const c = clock.current, dt = Math.min(raw, 0.1), before = now.current;
    if (run !== c.run) (c.run = run), (c.t = 0);
    else if (run !== null) c.t += dt;
    if (run !== null) {
      const k = Math.min(length - 1, Math.floor(c.t * rate));
      if (k !== passed.current) sfx('tick', { gain: 0.16, pitch: 0.7 });
      passed.current = k;
      now.current = order ? order[k] : k;
      if (!stageBridge.motionReduced()) turns.current += dt * 5;
    } else {
      passed.current = Infinity;
      now.current = active ? s.at : before;
      turns.current += (now.current - before) * 0.35;
    }
  }, -1);
  return { now, passed, turns };
}

/** The number of the picture in the gate for things that are printed: they change only with the picture. */
export function useShown(s: VideoState, roll: Roll): number {
  const [at, setAt] = useState(s.at);
  useFrame(() => {
    if (s.run !== null && roll.now.current !== at) setAt(roll.now.current);
  });
  return s.run === null ? s.at : at;
}
