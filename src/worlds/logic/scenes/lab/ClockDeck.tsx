import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PulseRing, type V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { material } from '../../../../platform/three/kit/materials.ts';

const FLAT: V3 = [-Math.PI / 2, 0, 0];

/** One press, one clock edge. A counter wheel keeps track, the small button clears every register. */
export function ClockDeck({ position, tick, cycle, disabled, onClock, onReset, title = '打一拍', resetTitle = '清零' }: { position: V3; tick: number; cycle: number; disabled: boolean; onClock: () => void; onReset: () => void; title?: string; resetTitle?: string }) {
  const hand = useRef<THREE.Group>(null);
  const angle = useRef(0);
  useFrame((_, dt) => {
    const goal = -(cycle % 12) * (Math.PI / 6);
    // always the short way round, so twelve is followed by one
    let d = (goal - angle.current) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    angle.current += d * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-16 * dt));
    hand.current!.rotation.y = angle.current;
  });
  return (
    <group position={[...position]}>
      <Block mat="aluminium" tint="#aab3ba" size={[2.86, 0.16, 2.9]} position={[0, 0.08, 0]} bevel={0.05} />
      <group userData={{ clock: 'edge' }}>
        <PushButton position={[-0.5, 0.16, 0.1]} radius={0.52} color="#e8a22e" disabled={disabled} onPress={onClock} />
      </group>
      <Engraving text={title} height={0.5} weight={700} color="#15191b" position={[-0.5, 0.17, 1.16]} rotation={FLAT} />
      <group userData={{ clock: 'reset' }}>
        <PushButton position={[0.92, 0.16, 0.3]} radius={0.3} color="#b8452f" disabled={disabled} onPress={onReset} />
      </group>
      <Engraving text={resetTitle} height={0.48} weight={700} color="#15191b" position={[0.9, 0.17, 1.16]} rotation={FLAT} />
      <group position={[0.92, 0.17, -0.82]} scale={0.84}>
        <mesh material={material('ceramic')} receiveShadow>
          <cylinderGeometry args={[0.52, 0.52, 0.06, 40]} />
        </mesh>
        <group ref={hand} position={[0, 0.05, 0]}>
          <mesh material={material('blackSteel')} position={[0, 0, -0.2]} castShadow>
            <boxGeometry args={[0.07, 0.03, 0.52]} />
          </mesh>
        </group>
      </group>
      <Engraving text={`第 ${cycle} 拍`} height={0.5} weight={700} color="#15191b" position={[-0.5, 0.17, -1.04]} rotation={FLAT} />
      <PulseRing position={[-0.5, 0.2, 0.1]} color="#ffc65a" radius={1.05} trigger={tick} />
    </group>
  );
}
