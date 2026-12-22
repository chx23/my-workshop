import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { hex2 } from '../../engine/v8.ts';
import { createV01State, type V01State } from '../../levels/v01Runtime.ts';
import { answerTable, createV02State, type V02State } from '../../levels/v02Runtime.ts';
import { createV03State, type V03State } from '../../levels/v03Runtime.ts';
import { createV04State, type V04State } from '../../levels/v04Runtime.ts';
import { Hall } from '../hall/Hall.tsx';
import { CardFace, PunchedCard } from '../hall/parts.tsx';
import { EncodeDesk } from './EncodeDesk.tsx';
import { MaskDesk } from './MaskDesk.tsx';
import { PatchDesk } from './PatchDesk.tsx';
import { StepDesk } from './StepDesk.tsx';
import { MACHINE, SEAMS, STATIONS, TAPES } from './layout.ts';

const IDLE = () => undefined;

/** One machine for the whole chapter; each act is another place at its desk. Typed loosely because four lessons share it. */
export function ByteMachineScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as V01State | undefined) ?? createV01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as V02State | undefined) ?? createV02State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as V03State | undefined) ?? createV03State(), [acts]);
  const d = useMemo(() => (acts[3]?.state as V04State | undefined) ?? createV04State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const cards = useMemo(
    () => [
      { title: '第 1 幕写出的指令码', text: a.answers.slice(0, 4).filter(Boolean).join(' ') || '还没有写' },
      { title: '第 2 幕追出的结果', text: answerTable(b.round, b.machine).slice(-2).map((x) => `${x.label}=${x.value}`).join(' ') },
      { title: '第 3 幕拨好的掩码', text: c.choices.filter((k) => k.op !== 'ROT').map((k) => hex2(k.mask)).join(' ') },
    ],
    [a, b, c]
  );
  // while an act hands over the card shows its result; afterwards it is still that same card
  const card = cards[Math.min(2, Math.max(0, handingOver ? index : index - 1))];
  return (
    <group>
      <Hall x0={MACHINE.x0} x1={MACHINE.x1} skin="byte" tapes={TAPES} seams={SEAMS} />
      <group position={[STATIONS[0], 0, 0]}>
        <EncodeDesk state={a} dispatch={index === 0 ? dispatch : IDLE} live={live && index === 0} grade={index === 0 ? grade : null} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <StepDesk state={b} dispatch={index === 1 ? dispatch : IDLE} live={live && index === 1} />
      </group>
      <group position={[STATIONS[2], 0, 0]}>
        <MaskDesk state={c} dispatch={index === 2 ? dispatch : IDLE} live={live && index === 2} grade={index === 2 ? grade : null} />
      </group>
      <group position={[STATIONS[3], 0, 0]}>
        <PatchDesk state={d} dispatch={index === 3 ? dispatch : IDLE} live={live && index === 3} free={closing} />
      </group>
      {closing ? (
        <group position={[STATIONS[3], 10.25, 1.5]}>
          <Block mat="brass" size={[10.4, 0.09, 0.09]} position={[0, 0.78, -0.02]} bevel={0.03} />
          {cards.map((k, i) => (
            <group key={k.title} position={[(i - 1) * 3.42, 0, 0]} scale={0.79}>
              <CardFace {...k} />
            </group>
          ))}
        </group>
      ) : null}
      <PunchedCard from={STATIONS[handingOver ? index : Math.max(0, index - 1)]} to={STATIONS[index]} moving={handingOver} y={5} z={5} {...card} />
    </group>
  );
}
