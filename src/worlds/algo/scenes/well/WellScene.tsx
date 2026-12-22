import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { createRecState, type RecAction, type RecState } from '../../levels/recursionRuntime.ts';
import { createQueueState, type QueueLevelAction, type QueueLevelState } from '../../levels/queueRuntime.ts';
import { Stacks } from './Stacks.tsx';
import { Stairwell } from './Stairwell.tsx';
import { Tower } from './Tower.tsx';
import { PLACES } from './layout.ts';

const IDLE = () => undefined;

/** The stairwell: a pile of calls on the first floor, a stack and a queue on the second. */
export function WellScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as RecState | undefined) ?? createRecState(), [acts]);
  const b = useMemo(() => (acts[1]?.state as QueueLevelState | undefined) ?? createQueueState(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  return (
    <group>
      <Stairwell />
      <group position={[PLACES[0], 0, 0]}>
        <Tower state={a} dispatch={index === 0 ? (dispatch as (x: RecAction) => void) : IDLE} live={live && index === 0} focus={index === 0} />
      </group>
      <group position={[PLACES[1], 0, 0]}>
        <Stacks state={b} before={a} dispatch={index === 1 ? (dispatch as (x: QueueLevelAction) => void) : IDLE} live={live && index === 1} focus={index === 1} closing={closing} />
      </group>
    </group>
  );
}
