import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';

export const REEL = 1.36;
const HUB = 0.42;
export const packRadius = (fill: number) => Math.sqrt(HUB ** 2 + (REEL * REEL * 0.86 - HUB ** 2) * Math.min(1, Math.max(0, fill)));

/** A side plate with three windows, so the wound tape can be seen. */
function plate() {
  const s = new THREE.Shape();
  s.absarc(0, 0, REEL, 0, Math.PI * 2, false);
  for (let k = 0; k < 3; k += 1) {
    const a = (k * 2 * Math.PI) / 3, h = new THREE.Path(), w = 0.72;
    h.absarc(0, 0, REEL * 0.86, a - w, a + w, false);
    h.absarc(0, 0, HUB * 1.25, a + w * 0.62, a - w * 0.62, true);
    s.holes.push(h);
  }
  const eye = new THREE.Path();
  eye.absarc(0, 0, 0.12, 0, Math.PI * 2, true);
  s.holes.push(eye);
  return new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 48 }).rotateX(-Math.PI / 2);
}

/** An open reel lying flat. `fill` is how much tape is on it; `pace` (radians a second) turns it. */
export function TapeReel({ position, fill, pace }: { position: V3; fill: number; pace: RefObject<number> }) {
  const side = useParts(plate);
  const turn = useRef<THREE.Group>(null), pack = useRef<THREE.Mesh>(null);
  const size = useSpring(packRadius(fill), 60, 15);
  const speed = useRef(0);
  useFrame((_, dt) => {
    speed.current += (pace.current - speed.current) * (1 - Math.exp(-4 * Math.min(dt, 0.1)));
    turn.current!.rotation.y -= speed.current * Math.min(dt, 0.1);
    pack.current!.scale.set(size.current, 1, size.current);
  });
  return (
    <group position={[...position]}>
      <group ref={turn}>
        <mesh geometry={side} material={material('aluminium')} position={[0, 0.29, 0]} castShadow receiveShadow />
        <mesh geometry={side} material={material('aluminium')} position={[0, -0.33, 0]} receiveShadow />
        <mesh material={material('steel')} position={[0, 0, 0]}>
          <cylinderGeometry args={[HUB, HUB, 0.6, 40]} />
        </mesh>
        {[0, 1, 2].map((k) => (
          <mesh key={k} material={material('blackSteel')} position={[Math.sin((k * 2 * Math.PI) / 3) * 0.24, 0.335, Math.cos((k * 2 * Math.PI) / 3) * 0.24]}>
            <cylinderGeometry args={[0.05, 0.05, 0.05, 12]} />
          </mesh>
        ))}
      </group>
      <mesh ref={pack} material={material('plastic', '#3a2014')} castShadow>
        <cylinderGeometry args={[1, 1, 0.52, 64]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.16, 20]} />
      </mesh>
    </group>
  );
}
