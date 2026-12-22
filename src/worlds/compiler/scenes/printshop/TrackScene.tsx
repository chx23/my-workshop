import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { toI16 } from '../../../cpu/engine/isa.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { replay } from '../../levels/execution.ts';
import { createCompilerState, inputsFor, type CompilerState } from '../../levels/compilerRuntime.ts';
import { stationX } from './layout.ts';
import { Tag } from './parts.tsx';
import { Room } from './Room.tsx';
import { SortBench } from './SortBench.tsx';
import { TrackBoard } from './TrackBoard.tsx';

const IDLE = () => undefined;
const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : Math.abs(a));

/** What the first machine of this room found out, hung up beside the second. A program that is not finished yet has found out nothing. */
function Divisor({ state }: { state: CompilerState }) {
  const [inputs, out] = useMemo(() => {
    const given = inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase);
    return [given.map(toI16), replay(state.compiled, given, () => undefined)?.outNum.map(toI16) ?? []];
  }, [state]);
  return out.length === 1 && out[0] === divisor(inputs[0], inputs[1]) ? <Tag text={`${inputs.join(' 和 ')} 的最大公约数是 ${out[0]}`} width={3.3} height={0.46} size={0.3} position={[2.2, 6.55, 0.1]} tint="#1f4a38" /> : null;
}

/** The machine room: a program as a track with switches, then a row of slugs that the program sorts. */
export function TrackScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const gcd = useMemo(() => (acts[0]?.state as CompilerState | undefined) ?? createCompilerState('C02'), [acts]);
  const sort = useMemo(() => (acts[1]?.state as CompilerState | undefined) ?? createCompilerState('C03'), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  return (
    <group>
      <Room stations={2} wall="tiles" />
      <group position={[stationX(0), 0, 0]}>
        <TrackBoard state={gcd} dispatch={index === 0 ? dispatch : IDLE} live={live && index === 0} grade={index === 0 && phase === 'result' ? grade : null} />
      </group>
      <group position={[stationX(1), 0, 0]}>
        <SortBench state={sort} dispatch={index === 1 ? dispatch : IDLE} live={live && index === 1} grade={index === 1 && phase === 'result' ? grade : null} closing={closing} />
        {closing ? <Divisor state={gcd} /> : null}
      </group>
    </group>
  );
}
