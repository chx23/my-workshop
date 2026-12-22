import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { CircuitAction, CircuitState } from '../../levels/circuitRuntime.ts';
import { PLAIN, STEP, backOf } from './layout.ts';
import { Room } from './Room.tsx';
import { Slate } from './Slate.tsx';
import { Station } from './Station.tsx';
import { Trolley } from './Trolley.tsx';
import { useLab } from './useLab.ts';

const ACTS = ['L04', 'L05'] as const;

/** Second stretch: the adder, and the same adder made to subtract. The sum is chalked up beside it. */
export function AdderLab(props: LevelViewProps<CircuitState, CircuitAction>) {
  const lab = useLab(props, ACTS);
  const signed = lab.index === 1;
  const { inputs, snap } = lab.shown;
  const out = snap?.outputs;
  return (
    <group>
      <Room stops={2} />
      {ACTS.map((id, i) => (
        <group key={id} position={[i * STEP, 0, 0]}>
          {/* slow enough to watch the carry climb from column to column */}
          <Station {...lab.at(i)} size={PLAIN} aside budget={2.2} />
        </group>
      ))}
      <Trolley x={lab.index * STEP + 4.75} z={backOf(PLAIN) - 0.9}>
        <Slate position={[0, 0.09, 0]} tags sum={{ a: inputs.A ?? 0, b: inputs.B ?? 0, carryIn: signed ? 1 : (inputs.Cin ?? 0), signed, got: signed ? out?.Diff : out?.Sum }} />
      </Trolley>
    </group>
  );
}
