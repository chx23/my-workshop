import { useMemo, useState } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { focusRound } from '../../levels/common.ts';
import { COURSE_RLE_IMAGE } from '../../engine/compression.ts';
import { createD04State, type D04Action, type D04State } from '../../levels/D04.runtime.ts';
import { createD05State, packingBits, type D05Action, type D05State } from '../../levels/D05.runtime.ts';
import { createD06State, type D06Action, type D06State } from '../../levels/D06.runtime.ts';
import { BEAM, STATIONS } from './layout.ts';
import { Negative } from './Negative.tsx';
import { PrintMachine } from './PrintMachine.tsx';
import { Room } from './Room.tsx';
import { SortMachine } from './SortMachine.tsx';
import { Reel, StoreMachine, homeSpot } from './StoreMachine.tsx';
import { Traveller } from './Traveller.tsx';

type AnyAction = D04Action | D05Action | D06Action;

/** The picture leaves the easel for the sorting table; there it is hoisted up until it is needed. */
const PRINT_LIFT = [[STATIONS[0] + 5.05, 4.2, -2.6], [STATIONS[0] + 5.05, BEAM.y - 2.1, BEAM.z]] as const;
const PRINT_RIDE = [PRINT_LIFT[1], [STATIONS[1] - 3.7, BEAM.y - 2.1, BEAM.z], [STATIONS[1] - 3.7, BEAM.y + 5, BEAM.z]] as const;
/** The wound film goes from the desk up to the rail, and on to its floor in the building. */
const REEL_LIFT = [[STATIONS[1] + 1, 1.6, 3.2], [STATIONS[1] + 4.2, BEAM.y - 0.9, BEAM.z]] as const;

const IDLE = () => undefined;

/**
 * One room for the whole chapter: a picture is printed, packed and put away. The machines of the
 * other acts stay as the player left them. Typed loosely because three lessons share it.
 */
export function DarkroomScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as D04State | undefined) ?? createD04State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as D05State | undefined) ?? createD05State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as D06State | undefined) ?? createD06State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const send = dispatch as (x: AnyAction) => void;
  const carried = carriedAs(chapter.carried, 'byte')?.pattern ?? null;
  const [stored, setStored] = useState(index === 2);
  const stage = (from: number) => (index > from ? 2 : handingOver && index === from ? 1 : 0);
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  return (
    <group>
      <Room />
      <PrintMachine x={STATIONS[0]} state={a} live={live && index === 0} failed={index === 0 ? failed : null} carried={carried} away={handingOver && index === 0} send={index === 0 ? send : IDLE} />
      <Traveller stage={stage(0)} lift={PRINT_LIFT} ride={PRINT_RIDE}>
        <group position={[0, -0.2, 0]}>
          <Negative pixels={COURSE_RLE_IMAGE} size={2.4} />
        </group>
      </Traveller>
      <SortMachine x={STATIONS[1]} state={b} index={index} live={live && index === 1} grade={index === 1 ? grade : null} send={index === 1 ? send : IDLE} />
      <Traveller stage={stage(1)} rod={0.9} lift={REEL_LIFT} ride={[REEL_LIFT[1], [STATIONS[2] - 7.8, BEAM.y - 0.9, BEAM.z], homeSpot(c, STATIONS[2])]} onArrive={() => setStored(true)}>
        <Reel />
      </Traveller>
      <StoreMachine x={STATIONS[2]} state={c} index={index} live={live && index === 2} closing={closing} stored={stored && index === 2} grade={index === 2 ? grade : null} rleBits={packingBits(b)} send={index === 2 ? send : IDLE} />
    </group>
  );
}
