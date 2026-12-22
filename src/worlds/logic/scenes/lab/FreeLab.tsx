import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { CircuitAction, CircuitState } from '../../levels/circuitRuntime.ts';
import { PLAIN } from './layout.ts';
import { Room } from './Room.tsx';
import { Station } from './Station.tsx';
import { useLab } from './useLab.ts';

const ACTS = ['S-LOGIC'] as const;

/** A bench of one's own: every part in the tray, nothing to hand in. */
export function FreeLab(props: LevelViewProps<CircuitState, CircuitAction>) {
  const lab = useLab(props, ACTS);
  return (
    <group>
      <Room stops={1} />
      <Station {...lab.at(0)} size={PLAIN} />
    </group>
  );
}
