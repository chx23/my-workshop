import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { createCompilerState, type CompilerState } from '../../levels/compilerRuntime.ts';
import { CallBench } from './CallBench.tsx';
import { stationX } from './layout.ts';
import { PrintBed } from './PrintBed.tsx';
import { Room } from './Room.tsx';
import { Tower } from './Tower.tsx';

const IDLE = () => undefined;

/** The press room: what goes into a function, a function that calls itself, and a function that prints. */
export function PressScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const stateOf = (i: number, id: string) => (acts[i]?.state as CompilerState | undefined) ?? createCompilerState(id);
  const swap = useMemo(() => stateOf(0, 'C04'), [acts]);
  const fact = useMemo(() => stateOf(1, 'C05'), [acts]);
  const badge = useMemo(() => stateOf(2, 'C06'), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const at = (i: number) => ({ dispatch: index === i ? dispatch : IDLE, live: live && index === i, grade: index === i && phase === 'result' ? grade : null });
  return (
    <group>
      <Room stations={3} wall="plaster" />
      <group position={[stationX(0), 0, 0]}>
        <CallBench state={swap} {...at(0)} />
      </group>
      <group position={[stationX(1), 0, 0]}>
        <Tower state={fact} {...at(1)} />
      </group>
      <group position={[stationX(2), 0, 0]}>
        <PrintBed state={badge} {...at(2)} closing={closing} />
      </group>
    </group>
  );
}
