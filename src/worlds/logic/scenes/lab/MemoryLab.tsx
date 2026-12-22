import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { CircuitAction, CircuitState } from '../../levels/circuitRuntime.ts';
import { readCells } from '../../levels/keepsakes.ts';
import { CellRack, type Cell } from './CellRack.tsx';
import { PLAIN, STEP, backOf } from './layout.ts';
import { Room } from './Room.tsx';
import { Station } from './Station.tsx';
import { Trolley } from './Trolley.tsx';
import { useLab } from './useLab.ts';

const ACTS = ['L06', 'L07', 'L08', 'L09'] as const;
const SCOPES = [['D', 'E', 'Q'], ['CntE', 'CntQ'], ['D', 'Stage1', 'Q'], ['Addr', 'W', 'Q']] as const;

/** What each board holds between ticks. */
function cellsOf(s: CircuitState, { inputs: i, snap }: ReturnType<typeof useLab>['shown']): Cell[] {
  const out = snap?.outputs;
  const row = (name: string, bits: number, port: string, open: boolean): Cell => ({ name, bits, value: out?.[port], on: open, open });
  switch (s.levelId) {
    case 'L06':
      return [row('触发器', 1, 'Q', i.E === 1)];
    case 'L07':
      return [row('寄存器', 8, 'RegQ', i.RegE === 1), row('计数器', 4, 'CntQ', i.CntE === 1)];
    case 'L08':
      return [row('第一级', 4, 'Stage1', i.E === 1), row('第二级', 4, 'Q', i.E === 1)];
    default:
      return readCells(s, snap?.state).map((value, k) => ({ name: `${k} 号格`, bits: 4, value, on: i.Addr === k, open: i.Addr === k && i.W === 1 }));
  }
}

/** Third stretch: from one bit that stays put to four words with addresses. */
export function MemoryLab(props: LevelViewProps<CircuitState, CircuitAction>) {
  const lab = useLab(props, ACTS);
  const s = lab.acts[lab.index];
  const cells = useMemo(() => cellsOf(s, lab.shown), [s, lab.shown]);
  return (
    <group>
      <Room stops={4} />
      {ACTS.map((id, i) => (
        <group key={id} position={[i * STEP, 0, 0]}>
          <Station {...lab.at(i)} size={PLAIN} scope={SCOPES[i]} />
        </group>
      ))}
      <Trolley x={lab.index * STEP + 4.7} z={backOf(PLAIN) - 0.9}>
        <CellRack position={[0, 0.09, 0]} title="电路记住的" cells={cells} />
      </Trolley>
    </group>
  );
}
