import { useFrame } from '@react-three/fiber';
import { useRef, useState, type MutableRefObject } from 'react';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';

export interface Playback {
  /** Steps already finished on the stage. It lags behind the schedule while someone is still walking. */
  readonly shown: number;
  /** Seconds into the step that is being acted out. */
  readonly clock: MutableRefObject<number>;
}

/** A schedule that only grew is acted out step by step; any other change is shown at once. `haste` limits how much a long queue is hurried. */
export function usePlayback(schedule: readonly number[], key: unknown, secs: (k: number) => number, onDone?: (k: number) => void, haste = 2.4): Playback {
  const [shown, setShown] = useState(schedule.length);
  const prev = useRef({ schedule, key });
  const clock = useRef(0);
  const reduced = stageBridge.motionReduced();
  if (prev.current.schedule !== schedule || prev.current.key !== key) {
    const old = prev.current;
    prev.current = { schedule, key };
    const grew = old.key === key && schedule.length > old.schedule.length && old.schedule.every((p, i) => p === schedule[i]);
    if (!grew || reduced) {
      clock.current = 0;
      if (shown !== schedule.length) setShown(schedule.length);
    }
  }
  const at = Math.min(shown, schedule.length);
  useFrame((_, dt) => {
    if (at >= schedule.length) return;
    // someone who clicks fast does not have to wait for every walk
    const hurry = Math.min(haste, 1 + 0.6 * (schedule.length - at - 1));
    clock.current += Math.min(dt, 0.05) * hurry;
    if (clock.current >= secs(at)) {
      clock.current = 0;
      setShown(at + 1);
      onDone?.(at);
    }
  });
  return { shown: at, clock };
}
