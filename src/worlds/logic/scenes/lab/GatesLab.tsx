import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { CircuitAction, CircuitState } from '../../levels/circuitRuntime.ts';
import { GATE_NAMES, workingGates } from '../../levels/keepsakes.ts';
import { ChipBox } from './ChipBox.tsx';
import { PLAIN, SMALL, STEP, backOf } from './layout.ts';
import { Room } from './Room.tsx';
import { Station } from './Station.tsx';
import { Trolley } from './Trolley.tsx';
import { useLab } from './useLab.ts';

const ACTS = ['L01', 'L02', 'L03'] as const;
const SIZES = [SMALL, PLAIN, PLAIN] as const;
const SCOPES = [['A', 'Y'], ['A', 'B', 'XOR'], ['S', 'A1', 'Y1']] as const;
/** From the box, the middle of the board: where a finished circuit is lifted off. */
const FROM: readonly V3[] = [[-3.4, -1.2, 5], [-4.85, -2, 6.8]];

/** First stretch of the bench: three boards, and the chips that come off them. */
export function GatesLab(props: LevelViewProps<CircuitState, CircuitAction>) {
  const lab = useLab(props, ACTS);
  const size = SIZES[lab.index];
  const small = size === SMALL;
  const box = lab.acts.flatMap((s, i) => (lab.done[i] ? workingGates(i, s) : GATE_NAMES[i].map(() => null)));
  return (
    <group>
      <Room stops={3} />
      {ACTS.map((id, i) => (
        <group key={id} position={[i * STEP, 0, 0]}>
          <Station {...lab.at(i)} size={SIZES[i]} scope={SCOPES[i]} />
        </group>
      ))}
      <Trolley x={lab.index * STEP + (small ? 3.35 : 4.95)} z={backOf(size) - (small ? 0.6 : 0.85)} scale={small ? 0.8 : 1}>
        <ChipBox position={[0, 0.09, 0]} chips={box} from={FROM[small ? 0 : 1]} />
      </Trolley>
    </group>
  );
}
