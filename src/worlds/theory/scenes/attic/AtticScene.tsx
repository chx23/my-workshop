import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { createT01State, type T01Action, type T01State } from '../../levels/T01.runtime.ts';
import { createT02State, type T02Action, type T02State } from '../../levels/T02.runtime.ts';
import { createT03State, standoff, verdictOf, type T03Action, type T03State } from '../../levels/T03.runtime.ts';
import { CounterBench } from './CounterBench.tsx';
import { JudgeBench } from './JudgeBench.tsx';
import { STATIONS } from './layout.ts';
import { Attic } from './Room.tsx';
import { TuringBench } from './TuringBench.tsx';

const IDLE = () => undefined;

/** One attic for the whole chapter: three machines on one bench, each keeping what the player left on it. */
export function AtticScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as T01State | undefined) ?? createT01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as T02State | undefined) ?? createT02State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as T03State | undefined) ?? createT03State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const send = dispatch as (x: T01Action | T02Action | T03Action) => void;
  const passed = phase === 'result' && Boolean(grade?.passed);
  return (
    <group>
      <Attic beat={{ steps: a.tick + b.tick + c.tick, endless: index === 2 && verdictOf(c).ran && !standoff(c).stops }} signs={[]} />
      <group position={[STATIONS[0], 0, 0]}>
        <TuringBench state={a} dispatch={index === 0 ? send : IDLE} live={live && index === 0} glory={index === 0 && (passed || handingOver)} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <CounterBench state={b} dispatch={index === 1 ? send : IDLE} live={live && index === 1} />
      </group>
      <group position={[STATIONS[2], 0, 0]}>
        <JudgeBench state={c} dispatch={index === 2 ? send : IDLE} live={live && index === 2} closing={closing} />
      </group>
    </group>
  );
}
