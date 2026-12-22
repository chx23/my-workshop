import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { PState } from '../engine/process.ts';
import { taskLight, taskTint } from './parts.tsx';

/**
 * A process as a wind-up robot. What it is doing can be read from its body: the key turns while it
 * runs, it shifts its weight in the queue, dozes while it waits and folds up when it is over.
 */
export function Robot({ index, name, state, raised }: { index: number; name: string; state: PState; raised: boolean }) {
  const body = useRef<THREE.Group>(null);
  const key = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const arms = useRef<(THREE.Group | null)[]>([]);
  const feet = useRef<(THREE.Group | null)[]>([]);
  const t = useRef(index * 1.7);
  const run = useSpring(state === 'running' ? 1 : 0, 60, 13);
  const sleep = useSpring(state === 'waiting' ? 1 : 0, 40, 11);
  const over = useSpring(state === 'terminated' ? 1 : 0, 70, 11);
  const up = useSpring(raised ? 1 : 0, 220, 17);
  const lamp = useRef<THREE.MeshBasicMaterial>(null);
  const [lit, dark] = useMemo(() => [new THREE.Color(taskLight(index)), new THREE.Color('#20252b')], [index]);
  useFrame((_, dt) => {
    const still = stageBridge.motionReduced();
    if (!still) t.current += Math.min(dt, 0.05);
    const s = t.current;
    const busy = run.current;
    const g = body.current!;
    const tap = state === 'ready' || state === 'new' ? 1 : 0;
    g.position.y = 0.1 * up.current + (still ? 0 : Math.abs(Math.sin(s * 9)) * 0.045 * busy + Math.sin(s * 1.5) * 0.014 * sleep.current) - over.current * 0.17;
    g.rotation.set(sleep.current * 0.12 + over.current * 0.3, 0, still ? 0 : Math.sin(s * 9) * 0.035 * busy + Math.sin(s * 2.1) * 0.02 * tap);
    key.current!.rotation.z += dt * (still ? 0 : 7 * busy + 0.25 * tap);
    // a blink every few seconds, and lids that sink while it waits
    const blink = !still && s % 3.4 < 0.12 ? 0.1 : 1;
    eyes.current!.scale.y = Math.max(0.08, blink * (1 - 0.82 * sleep.current) * (1 - over.current));
    lamp.current!.color.copy(lit).lerp(dark, Math.max(over.current, sleep.current * 0.35));
    arms.current.forEach((a, i) => {
      if (a) a.rotation.x = (still ? 0 : Math.sin(s * 9 + i * Math.PI) * 0.75 * busy) - up.current * 2.2 * (1 - over.current);
    });
    feet.current.forEach((f, i) => {
      if (f) f.rotation.x = still ? 0 : Math.max(0, Math.sin(s * 5)) * 0.3 * tap * (i ? 1 : 0);
    });
  });
  const tint = taskTint(index);
  return (
    <group scale={1.12}>
      {[-1, 1].map((s, i) => (
        <group key={s} ref={(g) => void (feet.current[i] = g)} position={[s * 0.18, 0.02, 0.02]}>
          <Block mat="blackSteel" size={[0.24, 0.12, 0.42]} position={[0, 0.05, 0.05]} bevel={0.05} />
        </group>
      ))}
      <group ref={body}>
        {[-1, 1].map((s) => (
          <mesh key={s} material={material('steel')} position={[s * 0.18, 0.18, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.2, 14]} />
          </mesh>
        ))}
        <Block mat="enamel" tint={tint} size={[0.8, 0.62, 0.56]} position={[0, 0.55, 0]} bevel={0.13} />
        <Block mat="ceramic" tint="#efe6d0" size={[0.56, 0.38, 0.04]} position={[0, 0.55, 0.275]} bevel={0.06} />
        <Engraving text={name} mono weight={700} height={0.4} color="#1b1206" position={[0, 0.55, 0.3]} />
        <mesh material={material('steel')} position={[0, 0.9, 0]}>
          <cylinderGeometry args={[0.11, 0.13, 0.12, 20]} />
        </mesh>
        <Block mat="enamel" tint={tint} size={[0.7, 0.48, 0.52]} position={[0, 1.17, 0]} bevel={0.15} />
        <Block mat="plastic" tint="#0b0e12" size={[0.54, 0.28, 0.05]} position={[0, 1.17, 0.25]} bevel={0.08} cast={false} />
        <group ref={eyes} position={[0, 1.17, 0.282]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.13, 0, 0]}>
              <circleGeometry args={[0.062, 22]} />
              {s < 0 ? <meshBasicMaterial ref={lamp} toneMapped={false} /> : <EyeTwin of={lamp} />}
            </mesh>
          ))}
        </group>
        {[-1, 1].map((s, i) => (
          <group key={s} ref={(g) => void (arms.current[i] = g)} position={[s * 0.47, 0.74, 0]}>
            <mesh material={material('steel')} castShadow>
              <sphereGeometry args={[0.1, 18, 14]} />
            </mesh>
            <mesh material={material('steel')} position={[s * 0.03, -0.2, 0]} castShadow>
              <capsuleGeometry args={[0.055, 0.24, 6, 14]} />
            </mesh>
            <mesh material={material('enamel', tint)} position={[s * 0.03, -0.38, 0]} castShadow>
              <sphereGeometry args={[0.095, 18, 14]} />
            </mesh>
          </group>
        ))}
        <mesh material={material('steel')} position={[0.18, 1.5, 0]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.24, 8]} />
        </mesh>
        <mesh material={material('brass')} position={[0.18, 1.64, 0]} castShadow>
          <sphereGeometry args={[0.06, 16, 12]} />
        </mesh>
        {/* the key sticks out above the shoulder so it is seen from the front */}
        <group ref={key} position={[-0.3, 1.02, -0.36]}>
          <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.045, 0.3, 12]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} material={material('brass')} position={[s * 0.19, 0, -0.1]} castShadow>
              <torusGeometry args={[0.14, 0.04, 10, 22]} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/** Both eyes share one material, so both follow one colour. */
function EyeTwin({ of }: { of: React.RefObject<THREE.MeshBasicMaterial | null> }) {
  const own = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    if (of.current) own.current!.color.copy(of.current.color);
  });
  return <meshBasicMaterial ref={own} toneMapped={false} />;
}
