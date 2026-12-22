import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { instructionLabel } from '../../engine/architectureSpec.ts';
import { liveSnapshot, type CircuitAction, type CircuitState } from '../../levels/circuitRuntime.ts';
import { createProgramState, type ProgramAction, type ProgramState } from '../../levels/programRuntime.ts';
import { DEEP, MAIN, STEP, backOf } from './layout.ts';
import { Listing } from './Listing.tsx';
import { MiniBoard, type Socket } from './MiniBoard.tsx';
import { ProgramStation } from './ProgramStation.tsx';
import { Room } from './Room.tsx';
import { Station } from './Station.tsx';
import { Trolley } from './Trolley.tsx';
import { useLab } from './useLab.ts';

const ACTS = ['L10', 'L11', 'L12', 'L13'] as const;
const PARTS = ['运算器', '取指', '控制器'] as const;
const FROM: V3 = [-5, -2.4, 7.4];

/** The program in the ROM on the board, and how far it has got. */
function RomListing({ s }: { s: CircuitState }) {
  const words = useMemo(() => s.circuit.nodes.find((n) => n.type === 'ROM')?.words ?? [], [s.circuit]);
  const pc = useMemo(() => liveSnapshot(s)?.outputs, [s]);
  // while an instruction is decoded and carried out the PC still points at it
  const at = typeof pc?.PC === 'number' && pc.PC < words.length ? pc.PC : null;
  return <Listing position={[0, 0.09, 0]} title="ROM 里的程序" lines={words.map((w) => instructionLabel(w))} at={at} />;
}

/**
 * Last stretch: three modules are built and plugged into the main board one by one, then the whole
 * board is wired, then it runs the player's program. The last two acts share one place at the bench.
 */
export function ComputerLab(props: LevelViewProps<CircuitState | ProgramState, CircuitAction | ProgramAction>) {
  const { chapter, phase, grade } = props;
  const lab = useLab(props as unknown as LevelViewProps<CircuitState, CircuitAction>, ACTS);
  const running = chapter.index === 4;
  const program = useMemo(() => (chapter.acts[4]?.state as ProgramState | undefined) ?? createProgramState(), [chapter.acts]);
  const sockets: Socket[] = [
    { name: '寄存器', filled: true, casing: chapter.carried?.own ? 'own' : 'given' },
    { name: '存储器', filled: true, casing: chapter.carried?.own ? 'own' : 'given' },
    ...PARTS.map((name, i): Socket => ({ name, filled: lab.done[i], casing: 'own' })),
  ];
  const stop = Math.min(chapter.index, 3);
  return (
    <group>
      <Room stops={4} />
      {ACTS.map((id, i) =>
        i === 3 && running ? null : (
          <group key={id} position={[i * STEP, 0, 0]}>
            <Station {...lab.at(i)} size={i === 3 ? MAIN : DEEP} aside main={i === 3} budget={i === 0 ? 1.4 : 0.55} />
          </group>
        )
      )}
      {running ? (
        <group position={[3 * STEP, 0, 0]}>
          <ProgramStation
            state={program}
            dispatch={props.dispatch as (a: ProgramAction) => void}
            live={lab.live}
            grade={grade}
            l13={chapter.acts[3]?.state as CircuitState | undefined}
            l13Passed={Boolean(chapter.acts[3]?.record)}
            closing={chapter.closing}
            passed={phase === 'result' && Boolean(grade?.passed)}
          />
        </group>
      ) : null}
      {running ? null : (
        <Trolley x={stop * STEP + (stop === 3 ? 5.25 : 4.75)} z={backOf(DEEP) + (stop === 3 ? 0.1 : -0.75)}>
          {stop === 3 ? <RomListing s={lab.acts[3]} /> : <MiniBoard position={[0, 0.09, 0]} sockets={sockets} from={FROM} />}
        </Trolley>
      )}
    </group>
  );
}
