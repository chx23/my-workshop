import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { createN05State, type N05LevelState } from '../../levels/N05.runtime.ts';
import { THREAD, createN06State, type N06LevelState } from '../../levels/N06.runtime.ts';
import { createN07State, type N07LevelState } from '../../levels/N07.runtime.ts';
import { createN08State, reduceN08, type N08Action, type N08LevelState } from '../../levels/N08.runtime.ts';
import { Deck } from './Deck.tsx';
import { LayerMachine } from './LayerMachine.tsx';
import { STATIONS, STOPS, seatsOf } from './layout.ts';
import { LookMachine, Spoiler } from './LookMachine.tsx';
import { LongSentence, OrganMachine } from './OrganMachine.tsx';
import { Sentence } from './Sentence.tsx';
import { StarMachine } from './StarMachine.tsx';
import { idOf } from './stars.ts';

const IDLE = () => undefined;
const SEATS = seatsOf(THREAD);

export function TowerScene(props: LevelViewProps<any, any>) {
  const { chapter, autoPlaying, phase, dispatch, grade } = props;
  const { index, acts, closing, handingOver } = chapter;
  const a = useMemo(() => (acts[0]?.state as N05LevelState | undefined) ?? createN05State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as N06LevelState | undefined) ?? createN06State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as N07LevelState | undefined) ?? createN07State(), [acts]);
  const d = useMemo(() => (acts[3]?.state as N08LevelState | undefined) ?? createN08State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const at = (i: number) => ({ live: live && index === i && !closing, dispatch: index === i ? dispatch : IDLE, grade: index === i ? grade : null });
  // after the last question the organ stays open: the player goes on writing, on a copy
  const [encore, setEncore] = useState<N08LevelState | null>(null);
  const song = closing ? (encore ?? d) : d;
  const play = closing ? (x: N08Action) => setEncore((s) => reduceN08(s ?? d, x)) : (at(3).dispatch as (x: N08Action) => void);
  const playable = at(3).live || closing;
  return (
    <group>
      <Deck />
      <group position={[STATIONS[0], 0, 0]}>
        <StarMachine state={a} {...at(0)} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <LookMachine state={b} {...at(1)} />
      </group>
      <group position={[STATIONS[2], 0, 0]}>
        <LayerMachine state={c} live={at(2).live} dispatch={at(2).dispatch} />
      </group>
      <group position={[STATIONS[3], 0, 0]}>
        <OrganMachine state={song} live={playable} grade={at(3).grade} closing={closing} dispatch={play} />
      </group>
      <Ride station={index}>
        {index === 0 ? <Sentence words={THREAD.map((text) => ({ text, tone: a.selected === idOf(text) ? 'lit' : 'plain' }))} seats={SEATS} live={at(0).live} onTap={(i) => dispatch({ type: 'selectToken', id: idOf(THREAD[i]) })} /> : null}
        {index === 1 ? <Spoiler state={b} {...at(1)} /> : null}
        {index === 2 ? <Sentence words={THREAD.map((text, i) => ({ text, tone: i === 2 ? 'lit' : i === 3 ? 'mark' : 'plain' }))} seats={SEATS} /> : null}
        {index === 3 ? <LongSentence state={song} live={playable} closing={closing} dispatch={play} /> : null}
      </Ride>
    </group>
  );
}

function Ride({ station, children }: { station: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(STATIONS[station] + STOPS[station][0], 26, 9.4);
  const z = useSpring(STOPS[station][1], 40, 12);
  useFrame(() => ref.current!.position.set(x.current, 0, z.current));
  return <group ref={ref}>{children}</group>;
}
