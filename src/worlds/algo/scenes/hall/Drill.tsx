import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, ThrowLever, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { studentOf } from '../../engine/students.ts';
import { drillCards, drillOver, drillProbes, drillTrace, type SearchAction, type SearchState } from '../../levels/searchRuntime.ts';
import { Counter, Glide, HitBox, Key, Plate, press, useChime } from '../archive/parts.tsx';
import { CARD_H, RecordCard } from './RecordCard.tsx';

const GAP = 1.13;
const slotX = (i: number) => (i - 3.5) * GAP - 0.9;

/** One card on the mat: face down until its turn comes, laid flat once it is out of the search. */
function Place({ id, i, open, next, out, lost, live, onTurn }: { id: number; i: number; open: boolean; next: boolean; out: boolean; lost: boolean; live: boolean; onTurn: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live && !open && !out);
  const fall = useSpring(out && !lost ? 1 : 0, 80, 13);
  const up = useSpring(lost ? 0.45 : next ? (hot ? 0.2 : 0.11) : hot ? 0.05 : 0, 200, 16);
  const nope = useRef(0);
  useFrame((_, dt) => {
    nope.current = Math.max(0, nope.current - dt * 2.6);
    ref.current!.rotation.x = -0.2 - 1.22 * fall.current;
    ref.current!.position.y = 0.16 + up.current - 0.1 * fall.current;
    ref.current!.rotation.z = Math.sin(nope.current * 26) * 0.05 * nope.current;
  });
  return (
    <Glide at={[slotX(i), 0, 0]} rate={6} hop={0.5}>
      <group
        ref={ref}
        {...handlers}
        onClick={press(live && !open && !out, () => {
          if (next) return onTurn();
          nope.current = 1;
          sfx('tick', { pitch: 0.6 });
        })}
      >
        <group position={[0, CARD_H / 2, 0]}>
          <RecordCard id={id} open={open || lost} back={next ? '?' : undefined} tone={lost ? '#e0705a' : undefined} />
          <HitBox size={[1.06, 1.42, 0.3]} />
        </group>
      </group>
    </Glide>
  );
}

/** Eight cards, two ways to look for one of them, and a lever that puts them out of order. */
export function Drill({ state, dispatch, live, focus }: { state: SearchState; dispatch: (a: SearchAction) => void; live: boolean; focus: boolean }) {
  const d = state.drill;
  const cards = drillCards(d);
  const probes = drillProbes(d);
  const over = drillOver(d);
  const result = drillTrace(d).result;
  const next = over ? -1 : probes[d.turned].index;
  const opened = probes.slice(0, d.turned).map((p) => p.index);
  const span = over ? null : d.method === 'half' ? probes[d.turned] : null;
  const missed = over && !result.found;
  const goal = studentOf(d.goal);
  const set = (s: Partial<Pick<typeof d, 'method' | 'sorted' | 'goal'>>) => dispatch({ type: 'drill', set: s });
  useChime(d.turned, () => {
    if (!focus || !d.turned) return;
    sfx(over ? (result.found ? 'success' : 'error') : 'press', { gain: 0.8 });
  });
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const others = [55, 21, 66, 7, 38, 12, 30, 40];
  const words = missed
    ? `二分说没有${goal.name}，可他就在第 ${cards.indexOf(d.goal) + 1} 张。没排好的卡片不能二分。`
    : over
      ? `翻了 ${d.turned} 张，找到${goal.name}。`
      : d.method === 'scan'
        ? `找 ${goal.key} 号${goal.name}：从左边第一张翻起，一张张往后。`
        : d.sorted
          ? `找 ${goal.key} 号${goal.name}：先翻正中间，再去他可能在的那一半。`
          : `卡片没排好。照样从中间翻，看看会怎样。`;
  return (
    <group position={[0.2, 0, 2.55]}>
      <Block mat="walnut" tint="#a08468" size={[8 * GAP + 0.5, 0.14, 1.9]} position={[-0.9, 0.07, 0.42]} bevel={0.05} />
      <Block mat="felt" tint="#2a5746" size={[8 * GAP + 0.24, 0.04, 1.66]} position={[-0.9, 0.14, 0.42]} bevel={0.01} cast={false} />
      {cards.map((id, i) => (
        <Place key={id} id={id} i={i} open={opened.includes(i)} next={i === next} out={!opened.includes(i) && (span ? i < span.lo || i > span.hi : over && d.method === 'half')} lost={missed && id === d.goal} live={live} onTurn={() => dispatch({ type: 'turn' })} />
      ))}
      <Plate text={words} height={0.4} width={8.9} position={[-0.9, 0.12, 1.62]} rotation={[-0.85, 0, 0]} tint={missed ? '#e8a08a' : over ? '#b9d08a' : '#dcbd80'} />
      <group position={[4.55, 0, 0]}>
        <Counter value={d.turned} digits={1} position={[2.1, 0.52, -0.5]} label="翻了" />
        <Key position={[0.35, 0.82, -0.5]} rotation={[-0.3, 0, 0]} width={1.5} text="一张张翻" on={d.method === 'scan'} live={live} onPress={() => set({ method: 'scan' })} />
        <Key position={[0.35, 0.3, -0.34]} rotation={[-0.3, 0, 0]} width={1.5} text="从中间翻" on={d.method === 'half'} live={live} onPress={() => set({ method: 'half' })} />
        <ThrowLever position={[0.4, 0, 0.98]} length={0.66} on={!d.sorted} disabled={!live} onThrow={(mixed) => set({ sorted: !mixed })}>
          <Plate text="排好" height={0.32} position={[-0.56, 0.06, 0.52]} rotation={[-0.9, 0, 0]} tint={d.sorted ? '#f2c65c' : '#b99a62'} />
          <Plate text="打乱" height={0.32} position={[0.56, 0.06, 0.52]} rotation={[-0.9, 0, 0]} tint={d.sorted ? '#b99a62' : '#f2c65c'} />
        </ThrowLever>
        <PushButton position={[2.1, 0, 0.85]} radius={0.3} disabled={!live} color="#8fbf9a" onPress={() => set({ goal: others[(others.indexOf(d.goal) + 1) % others.length] })}>
          <Plate text="换个人找" height={0.32} position={[0, 0.04, 0.7]} rotation={[-0.95, 0, 0]} />
        </PushButton>
      </group>
    </group>
  );
}
