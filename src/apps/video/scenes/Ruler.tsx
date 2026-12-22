import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { SHARES } from '../model.ts';
import { placeOn, poseAt, type Track } from './layout.ts';
import { sightPlane, useSight } from './Strip.tsx';

/** A brass pointer on the tape of one picture: how much of it will be left? */
export function Ruler({ visible, track, at, top, length, share, live, onChange }: { visible: boolean; track: Track; at: number; top: number; length: number; share: number | null; live: boolean; onChange: (share: number) => void }) {
  const p = poseAt(placeOn(track, at)), root = useRef<THREE.Group>(null), g = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'ns-resize');
  const start = useBenchDrag(live), sight = useSight();
  const y = useSpring(-length * ((share ?? 100) / 100), 240, 24);
  useFrame(() => {
    g.current!.position.y = y.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const r = root.current!.parent!;
    let sent = share;
    start(e, {
      plane: sightPlane(r),
      move(q) {
        // the plane lies a little in front of the tape; the slip is far below one stop
        const part = ((top - sight(r, q).y) / length) * 100;
        const next = SHARES.reduce((a, b) => (Math.abs(b - part) < Math.abs(a - part) ? b : a));
        if (next === sent) return;
        sfx('tick', { gain: 0.6 });
        onChange((sent = next));
      },
      finish: () => undefined,
    });
  };
  return (
    <group ref={root} visible={visible} position={[p.x, top, p.z + 0.12]} rotation={[0, p.yaw, 0]}>
      <mesh visible={false} position={[0.3, -length / 2, 0.1]} {...handlers} onPointerDown={live ? down : undefined}>
        <boxGeometry args={[1.8, length + 0.5, 0.4]} />
      </mesh>
      {SHARES.map((v) => (
        <Block key={v} mat="brass" size={[v === share ? 0.2 : 0.12, 0.025, 0.02]} position={[-0.42, (-length * v) / 100, 0]} bevel={0.005} cast={false} />
      ))}
      <group ref={g}>
        <Block mat="brass" tint={hot ? '#f0c983' : undefined} size={[0.86, 0.06, 0.08]} position={[0.02, 0, 0]} bevel={0.02} />
        <Block mat="enamel" tint={hot ? '#f0c05a' : '#d8a33c'} size={[0.74, 0.38, 0.1]} position={[0.78, 0, 0]} bevel={0.05} />
        <Engraving text={share === null ? '？' : `${share}%`} height={0.34} weight={700} color="#120c02" position={[0.78, 0, 0.055]} />
      </group>
    </group>
  );
}
