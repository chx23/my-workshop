import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { D04_ROUNDS, d04RoundState, type D04Action, type D04State } from '../../levels/D04.runtime.ts';
import { Easel } from './Easel.tsx';
import { Turret } from './Turret.tsx';
import { TypeCase } from './TypeCase.tsx';

/** Act one: characters and colours go in at the console, type and a print come out behind it. */
export function PrintMachine({ x, state, live, failed, carried, away, send }: { x: number; state: D04State; live: boolean; failed: number | null; carried: number | null; away: boolean; send: (a: D04Action) => void }) {
  return (
    <group position={[x, 0, 0]}>
      <TypeCase position={[-2.95, 3.8, -3.3]} rotation={[-0.16, 0.05, 0]} pattern={state.asciiPattern} />
      <Easel position={[5.05, 4.05, -3.3]} rotation={[-0.16, -0.08, 0]} state={state} round={state.round} carried={carried} away={away} />
      <Turret state={state} round={state.round} live={live} carried={carried} send={send} />
      <CardBoard position={[-8.9, 1.9, -1.2]} rotation={[-0.2, 0.3, 0]} cards={D04_ROUNDS.map((r, i) => ({ label: r.label, state: d04RoundState(state, i, failed) }))} value={state.round} live={live} onPick={(index) => send({ type: 'selectRound', index })} />
    </group>
  );
}
