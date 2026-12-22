import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { METHOD_IDS, METHOD_NAME, type MethodId } from '../engine/methods.ts';
import type { Thought } from '../engine/search.ts';
import { rightIn } from '../model.ts';
import { spot, type Plot } from './chart.ts';
import { STATIONS } from './layout.ts';
import { useThinking } from './Thinking.tsx';

/** One level of every tree is equally high, so that the taller tree really looked further ahead. */
const STEP = 0.0365;
const plotOf = (i: number): Plot => ({ aside: [-0.67, -0.355, -0.045, 0.3][i], low: 0.307, open: 1.02, wide: 0.3, ring: (ply) => 0.02 + ply * STEP });
const PLOTS = METHOD_IDS.map((_, i) => plotOf(i));

export function Fans({ answer, guess, best, live, onPick }: { answer: Readonly<Record<MethodId, Thought>> | null; guess: MethodId | null; best: MethodId; live: boolean; onPick: (id: MethodId) => void }) {
  return (
    <group>
      {METHOD_IDS.map((id, i) => (
        <Fan key={id} id={id} plot={PLOTS[i]} thought={answer?.[id] ?? null} guessed={guess === id} on={answer !== null && best === id} live={live} onPick={() => onPick(id)} />
      ))}
    </group>
  );
}

function Fan({ id, plot, thought, guessed, on, live, onPick }: { id: MethodId; plot: Plot; thought: Thought | null; guessed: boolean; on: boolean; live: boolean; onPick: () => void }) {
  const { drawing } = useThinking({ tree: thought?.tree ?? null, line: thought?.line ?? NONE, station: 'inspect', plot, root: null, dim: thought !== null && !on, crowd: 5 });
  const at = useMemo(() => {
    const p = [0, 0, 0];
    spot(plot, 0, 0, p);
    return new THREE.Vector3(p[0], p[1] - 1.05, p[2]).multiplyScalar(0.985);
  }, [plot]);
  const { hot, handlers } = useHot(live);
  const plate = useRef<THREE.Group>(null);
  useFrame(() => {
    // the names face the middle of the hall
    plate.current!.rotation.set(0, -plot.aside, 0);
  });
  const good = thought !== null && rightIn(thought.rod), lit = thought ? on : guessed;
  const rows = [...(thought ? [{ text: `看完 ${thought.depth} 步，${good ? '守得住' : '会输'}`, color: good ? '#8df2b8' : '#ff9a80' }] : []), ...(guessed ? [{ text: thought ? '你猜的' : '你猜它最深', color: '#ffd58a' }] : [])];
  return (
    <>
      {drawing}
      <group rotation={[0, STATIONS.inspect, 0]}>
        <group ref={plate} position={at} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
          <mesh position={[0, -0.05, -0.06]}>
            <planeGeometry args={[6.9, 1.36]} />
            <meshBasicMaterial color={lit ? '#5a3508' : hot ? '#24386f' : '#0a1230'} transparent opacity={0.92} toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.71, -0.05]}>
            <planeGeometry args={[6.9, 0.06]} />
            <meshBasicMaterial color={lit ? '#ffc04f' : '#5b7cc9'} toneMapped={false} />
          </mesh>
          <Engraving glow text={METHOD_NAME[id]} height={0.94} weight={700} color={lit ? '#fff0cf' : '#cfdcff'} position={[0, -0.02, 0]} />
        </group>
        {rows.map((row, i) => (
          <Engraving key={i} glow text={row.text} height={1.0} weight={700} color={row.color} position={[at.x * 0.99, at.y - 1.24 - i * 0.98, at.z * 0.99]} rotation={[0, -plot.aside, 0]} />
        ))}
      </group>
    </>
  );
}
const NONE: readonly number[] = [];
