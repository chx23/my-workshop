import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import type * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import type { Tree } from '../engine/search.ts';
import { spot, type Plot } from './chart.ts';
import { STATIONS, type Station } from './layout.ts';

/** Which ring of the tree is whose move, written along its lower edge. */
export function Levels({ tree, plot, station, clock, end = -1, names = ['它', '你'] }: { tree: Tree; plot: Plot; station: Station; clock: RefObject<number>; end?: 1 | -1; names?: readonly [string, string] }) {
  const deepest = useMemo(() => tree.ply.reduce((a, b) => Math.max(a, b), 1), [tree]);
  const root = useRef<THREE.Group>(null);
  const places = useMemo(
    () =>
      Array.from({ length: deepest }, (_, i) => {
        const p = [0, 0, 0];
        spot(plot, plot.ring(i + 1, deepest), end * (plot.open + 0.13), p);
        return { at: [p[0] * 0.98, p[1] - 0.1, p[2] * 0.98] as const, turn: Math.atan2(-p[0], -p[2]) };
      }),
    [deepest, plot, end]
  );
  useFrame(() => {
    root.current!.visible = (clock.current ?? 0) > 0.35;
  });
  return (
    <group ref={root} rotation={[0, STATIONS[station], 0]} visible={false}>
      {places.map(({ at, turn }, i) => (
        <Engraving key={i} glow text={`${i + 1} ${names[i % 2]}`} height={0.78} weight={700} color={i % 2 ? '#ffc48a' : '#9cc4ff'} position={at} rotation={[0, turn, 0]} />
      ))}
    </group>
  );
}
