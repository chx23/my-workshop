import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { createT04State, type T04Action, type T04State } from '../../levels/T04.runtime.ts';
import { createT05State, type T05Action, type T05State } from '../../levels/T05.runtime.ts';
import { LockBench } from './LockBench.tsx';
import { RouteBench } from './RouteBench.tsx';
import { Vault } from './Room.tsx';
import { STATIONS } from './layout.ts';

const IDLE = () => undefined;

/** The vault under the attic. The wall that counts the routes of act four is what guards the lock of act five. */
export function VaultScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as T04State | undefined) ?? createT04State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as T05State | undefined) ?? createT05State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const send = dispatch as (x: T04Action | T05Action) => void;
  return (
    <group>
      <Vault />
      <group position={[STATIONS[0], 0, 0]}>
        <RouteBench state={a} dispatch={index === 0 ? send : IDLE} live={live && index === 0} active={index === 0} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <LockBench state={b} dispatch={index === 1 ? send : IDLE} live={live && index === 1} active={index === 1} closing={closing} />
      </group>
    </group>
  );
}
