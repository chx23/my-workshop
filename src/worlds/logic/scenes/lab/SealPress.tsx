import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';

/** A small hand press. One pull closes the chosen parts into a chip of their own. */
export function SealPress({ position, line, disabled, onPress }: { position: V3; line: string; disabled: boolean; onPress: () => void }) {
  const ram = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled);
  const t = useRef(1);
  const [struck, setStruck] = useState(false);
  useFrame((_, dt) => {
    if (t.current < 1) {
      t.current = stageBridge.motionReduced() ? 1 : Math.min(1, t.current + dt / 0.62);
      if (t.current > 0.42 && !struck) {
        setStruck(true);
        sfx('relay', { pitch: 0.7 });
      }
    }
    // down fast, a short hold, back up slowly
    const k = t.current < 0.42 ? (t.current / 0.42) ** 2 : t.current < 0.55 ? 1 : 1 - (t.current - 0.55) / 0.45;
    ram.current!.position.y = 1.42 - 0.62 * k;
    arm.current!.rotation.z = -0.5 + 1.15 * k + (hot ? 0.08 : 0);
  });
  const pull = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (disabled || e.delta > 6) return;
    t.current = 0;
    setStruck(false);
    onPress();
  };
  return (
    <group position={[...position]} scale={0.86} userData={{ press: true }}>
      <group {...handlers} onClick={pull}>
        <mesh visible={false} position={[0.2, 1.1, 0]}>
          <boxGeometry args={[2.6, 2.6, 1.6]} />
        </mesh>
        <Block mat="iron" tint="#2c4a45" size={[1.9, 0.24, 1.5]} position={[0, 0.12, 0]} bevel={0.06} />
        <Block mat="iron" tint="#2c4a45" size={[0.44, 2.2, 0.6]} position={[-0.62, 1.2, -0.3]} bevel={0.08} />
        <Block mat="iron" tint="#2c4a45" size={[1.35, 0.5, 0.62]} position={[-0.12, 2.1, -0.3]} bevel={0.1} />
        <Block mat="steel" size={[0.9, 0.12, 0.8]} position={[0.2, 0.3, -0.2]} />
        <group ref={ram} position={[0.2, 1.42, -0.3]}>
          <mesh material={material('steel')} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 1.1, 20]} />
          </mesh>
          <Block mat="brass" size={[0.7, 0.18, 0.62]} position={[0, -0.56, 0.06]} />
        </group>
        <group ref={arm} position={[0.2, 2.1, 0.08]}>
          <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.2, 28]} />
          </mesh>
          <mesh material={material('steel', hot ? '#ffe9bd' : undefined)} position={[0.54, 0, 0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.055, 0.06, 1.04, 14]} />
          </mesh>
          <mesh material={material('enamel', '#b8452f')} position={[1.08, 0, 0.04]} castShadow>
            <sphereGeometry args={[0.17, 22, 16]} />
          </mesh>
        </group>
      </group>
      <Block mat="aluminium" size={[2.24, 0.07, 0.62]} position={[0.1, 0.05, 1.12]} />
      <Engraving text={line} height={0.48} weight={700} color="#15191b" position={[0.1, 0.09, 1.12]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}
