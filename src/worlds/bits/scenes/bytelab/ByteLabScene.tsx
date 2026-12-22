import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { encodeFloat8 } from '../../engine/float8.ts';
import { createD01State, type D01Action, type D01State } from '../../levels/D01.runtime.ts';
import { createD02State, type D02Action, type D02State } from '../../levels/D02.runtime.ts';
import { D03_ROUNDS, createD03State, orderSum, type D03Action, type D03State } from '../../levels/D03.runtime.ts';
import { Balance } from './Balance.tsx';
import { Carriage } from './Carriage.tsx';
import { FLOAT_FACE, FLOAT_TINTS, PLAIN_TINTS, UNSIGNED_FACE, nibbleFace } from './faces.ts';
import { STATIONS } from './layout.ts';
import { RingMachine } from './RingMachine.tsx';
import { Room } from './Room.tsx';
import { RulerMachine } from './RulerMachine.tsx';

type AnyAction = D01Action | D02Action | D03Action;

const IDLE = () => undefined;

/**
 * One room for the whole chapter. The eight levers ride a rail car from machine to machine; each
 * machine reads the very same positions its own way. Machines of the other acts stay where they
 * are, showing what the player left on them. Typed loosely because three lessons share it.
 */
export function ByteLabScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, closing, handingOver } = chapter;
  const a = useMemo(() => (acts[0]?.state as D01State | undefined) ?? createD01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as D02State | undefined) ?? createD02State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as D03State | undefined) ?? createD03State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const send = dispatch as (x: AnyAction) => void;

  let pattern: number;
  let locked = !live;
  let toggle: (bit: number) => void;
  if (index === 0) {
    pattern = a.pattern;
    toggle = (bit) => send({ type: 'toggle', bit });
  } else if (index === 1) {
    pattern = b.picks[b.round] ?? 0;
    toggle = (bit) => send({ type: 'pick', pattern: pattern ^ (1 << bit) });
  } else {
    const round = D03_ROUNDS[c.round];
    pattern = closing ? c.free : round.kind === 'encode' ? c.patterns[c.round] : round.kind === 'decode' ? round.pattern : encodeFloat8(orderSum(c).stored).pattern;
    // a byte that is given, or the result of a sum, cannot be changed by hand
    if (!closing && round.kind !== 'encode') locked = true;
    toggle = (bit) => send(closing ? { type: 'toggleFree', bit } : { type: 'toggle', bit });
  }
  const face = index === 0 ? UNSIGNED_FACE : index === 1 ? nibbleFace(b.view) : FLOAT_FACE;

  return (
    <group>
      <Room />
      <Carriage station={index} pattern={pattern} face={face} tints={index === 2 ? FLOAT_TINTS : PLAIN_TINTS} locked={locked} onToggle={toggle} />
      <group position={[STATIONS[0], 0, 0]}>
        <Balance state={a} dispatch={index === 0 ? send : IDLE} live={live && index === 0} focus={index === 0} settled={a.answers.every((x) => x !== null)} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <RingMachine state={b} dispatch={index === 1 ? send : IDLE} live={live && index === 1} grade={index === 1 ? grade : null} onPick={(p) => index === 1 && send({ type: 'pick', pattern: p })} />
      </group>
      <group position={[STATIONS[2], 0, 0]}>
        <RulerMachine state={c} dispatch={index === 2 ? send : IDLE} live={live && index === 2} grade={index === 2 ? grade : null} closing={closing} />
      </group>
    </group>
  );
}
