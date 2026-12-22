import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { PLACES, TABLE } from './layout.ts';
import { RecordCard } from './RecordCard.tsx';
import { STUDENTS } from '../../engine/students.ts';

const Y = 4.5;
const Z = -4.3;
const PARK = 6.3;
const wire = (() => {
  const g = new THREE.CylinderGeometry(0.022, 0.022, 1, 8);
  g.rotateZ(Math.PI / 2);
  return g;
})();

/** The overhead wire that takes the eight cards from one place to the next. */
export function Carrier({ index, leaving }: { index: number; leaving: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const x = useRef(PLACES[index] + PARK);
  const v = useRef(0);
  const was = useRef(false);
  useEffect(() => {
    if (leaving && !was.current) sfx('whoosh', { pitch: 0.7, gain: 0.5 });
    was.current = leaving;
  }, [leaving]);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 1 / 30);
    const goal = leaving && index < PLACES.length - 1 ? PLACES[index] + 15 : PLACES[index] + PARK;
    if (stageBridge.motionReduced()) {
      x.current = goal;
      v.current = 0;
    } else {
      const a = (goal - x.current) * 7 - v.current * 4.6;
      v.current += THREE.MathUtils.clamp(a, -60, 60) * dt;
      x.current += v.current * dt;
      ref.current!.rotation.z += (THREE.MathUtils.clamp(-a * 0.012, -0.35, 0.35) - ref.current!.rotation.z) * Math.min(1, dt * 7);
    }
    ref.current!.position.x = x.current;
  });
  const long = TABLE.x1 - TABLE.x0 + 20;
  return (
    <group position={[0, Y, Z]}>
      <mesh geometry={wire} material={material('steel')} position={[(TABLE.x0 + TABLE.x1) / 2, 0.06, 0]} scale={[long, 1, 1]} />
      <group ref={ref}>
        {[-0.45, 0.45].map((d) => (
          <group key={d} position={[d, 0.06, 0]}>
            <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.13, 0.13, 0.08, 24]} />
            </mesh>
            <Block mat="brass" size={[0.05, 0.6, 0.05]} position={[0, -0.32, 0]} />
          </group>
        ))}
        <Block mat="walnut" tint="#a08468" size={[1.3, 0.5, 0.86]} position={[0, -0.8, 0]} bevel={0.06} />
        <Block mat="brass" size={[1.34, 0.06, 0.9]} position={[0, -0.57, 0]} bevel={0.02} />
        <group position={[0, -0.42, 0.24]} scale={0.8}>
          {STUDENTS.slice(0, 4).map((s, i) => (
            <group key={s.key} position={[0, 0.02 * i, -i * 0.12]} rotation={[-0.06, 0, (i - 1.5) * 0.02]}>
              <RecordCard id={s.key} open={false} />
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}
