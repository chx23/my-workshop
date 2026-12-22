import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { OUT_RATE } from '../engine/render.ts';
import { playing } from '../ui/player.ts';

/** The inside of the cone is what one sees. */
const pulp = new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.9, side: THREE.DoubleSide });

/** A studio monitor. The cone goes where the sample that is sounding pushes it. Press it to play. */
export function Speaker({ position, rotation, live, onPress }: { position: V3; rotation?: V3; live: boolean; onPress: () => void }) {
  const cone = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const { bowl, small } = useParts(() => {
    const lathe = (r: number, deep: number) => new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => new THREE.Vector2(r * (0.16 + (0.84 * i) / 13), deep * (i / 13) ** 0.7)), 56).rotateX(Math.PI / 2);
    return { bowl: lathe(0.98, 0.42), small: lathe(0.3, 0.1) };
  });
  useFrame((_, dt) => {
    const now = playing(), z = cone.current!.position;
    // the eye cannot follow single samples: show the largest push of this frame
    let push = 0;
    if (now) {
      const { data, gain } = now.clip, at = Math.floor(now.at * OUT_RATE);
      for (let i = at; i < at + 700; i += 14) if (Math.abs(data[0][i] ?? 0) > Math.abs(push)) push = data[0][i];
      push = (push / gain) * 0.16;
    }
    z.z += (0.06 + push - z.z) * (1 - Math.exp(-50 * Math.min(dt, 0.05)));
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && onPress()) : undefined}>
      <Block mat="walnut" tint={hot ? '#e3c7a5' : '#c0a184'} size={[2.7, 4.1, 2.0]} position={[0, 2.05, -1]} bevel={0.1} />
      <Block mat="blackSteel" tint="#262322" size={[2.44, 3.84, 0.08]} position={[0, 2.05, 0.0]} bevel={0.04} cast={false} />
      <mesh material={material('brass')} position={[0, 1.42, 0.05]}>
        <torusGeometry args={[1.08, 0.07, 14, 72]} />
      </mesh>
      <group position={[0, 1.42, 0]}>
        <mesh material={material('rubber', '#0c0a09')} position={[0, 0, 0.045]}>
          <circleGeometry args={[1.05, 64]} />
        </mesh>
        <group ref={cone} position={[0, 0, 0.06]}>
          <mesh geometry={bowl} material={pulp} position={[0, 0, 0.02]} />
          <mesh material={material('brass', '#caa055')} position={[0, 0, 0.06]} scale={[1, 1, 0.55]}>
            <sphereGeometry args={[0.3, 32, 18]} />
          </mesh>
        </group>
      </group>
      <mesh material={material('brass')} position={[0, 3.26, 0.05]}>
        <torusGeometry args={[0.42, 0.045, 12, 48]} />
      </mesh>
      <mesh geometry={small} material={pulp} position={[0, 3.26, 0.05]} />
      <mesh material={material('steel')} position={[0, 3.26, 0.08]} scale={[1, 1, 0.6]}>
        <sphereGeometry args={[0.16, 24, 16]} />
      </mesh>
    </group>
  );
}
