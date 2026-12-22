import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { useMemo } from 'react';
import { createCompilerState, type CompilerState } from '../../levels/compilerRuntime.ts';
import type { RelicData } from '../../../../platform/relics.ts';
import { syntaxTreeRelic } from '../../levels/relics.ts';
import { createGrammarState, finishedGrammar, type GrammarState } from '../../levels/grammarRuntime.ts';
import { GrammarBench } from './GrammarBench.tsx';
import { stationX } from './layout.ts';
import { LineMachine } from './LineMachine.tsx';
import { Room } from './Room.tsx';

const IDLE = () => undefined;

/** The composing room: a sentence becomes a tree on the first machine, a grammar on the second. */
export function ComposingScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const line = useMemo(() => (acts[0]?.state as CompilerState | undefined) ?? createCompilerState('C01'), [acts]);
  const grammar = useMemo(() => (acts[1]?.state as GrammarState | undefined) ?? createGrammarState(), [acts]);
  const beside = useMemo(() => (closing ? (syntaxTreeRelic(line)?.data as RelicData['syntaxTree'] | undefined) ?? null : null), [closing, line]);
  const shown = useMemo(() => (closing ? finishedGrammar(grammar) : grammar), [closing, grammar]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  return (
    <group>
      <Room stations={2} wall="cases" />
      <group position={[stationX(0), 0, 0]}>
        <LineMachine state={line} dispatch={index === 0 ? dispatch : IDLE} live={live && index === 0} pattern="int r2" />
      </group>
      <group position={[stationX(1), 0, 0]}>
        <GrammarBench state={shown} dispatch={index === 1 ? dispatch : IDLE} live={live && index === 1} open={closing} beside={beside} />
      </group>
    </group>
  );
}
