import { useEffect, useRef, useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { endOf } from '../engine/drive.ts';
import type { DiskAction, DiskState, Run } from '../model.ts';
import { clock } from '../scenes/clock.ts';
import { leaveSpindle, spin } from './spindle.ts';

/**
 * A run is over when its film is. The state already holds the result of the engine; this only tells
 * it that the player has seen it. A demonstration sends the same ending from its own script.
 */
export function useDisk({ state, dispatch, autoPlaying, phase, grade }: AppViewProps<DiskState, DiskAction>) {
  const { run } = state;
  const now = useRef(dispatch);
  now.current = dispatch;
  const [ended, setEnded] = useState<Run | null>(null);
  useEffect(() => {
    if (!run) return;
    if (stageBridge.motionReduced()) {
      const id = window.setTimeout(() => setEnded(run), 60);
      return () => window.clearTimeout(id);
    }
    spin(true);
    const id = window.setTimeout(() => setEnded(run), clock.play(run) * 1000 + 40);
    return () => {
      window.clearTimeout(id);
      spin(false);
      const { ops } = run.parts[run.parts.length - 1], end = ops[ops.length - 1];
      clock.stop(endOf(end));
    };
  }, [run]);
  useEffect(() => leaveSpindle, []);
  // any action puts a failed verdict away: the end of a run must not take it from under the reader's eyes
  const wait = autoPlaying || phase === 'grading' || (grade !== null && !grade.passed);
  useEffect(() => {
    if (!wait && run && ended === run) now.current({ type: 'tick' });
  }, [wait, ended, run]);
}
