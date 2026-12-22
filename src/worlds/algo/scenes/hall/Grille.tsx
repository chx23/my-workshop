import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { Rows, type At } from '../archive/parts.tsx';

const shackle = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([[-0.24, -0.1], [-0.24, 0.24], [-0.17, 0.44], [0, 0.52], [0.17, 0.44], [0.24, 0.24], [0.24, 0]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
  36,
  0.06,
  14
);

/**
 * The card rail is behind bars, held by the lock that came from the last world. It springs open
 * when the hall is entered, and the bars sink into the rail's own box.
 */
export function Grille({ position, width, height, holders, closed, start }: { position: V3; width: number; height: number; holders: readonly string[]; /** Begins locked. */ closed: boolean; /** The player has arrived. */ start: boolean }) {
  const bars = useRef<THREE.Group>(null);
  const lock = useRef<THREE.Group>(null);
  const bow = useRef<THREE.Group>(null);
  const t = useRef(closed && !stageBridge.motionReduced() ? 0 : 99);
  const said = useRef(0);
  const at = useMemo(() => {
    const n = Math.round(width / 0.42);
    return Array.from({ length: n + 1 }, (_, i): At => [(i / n - 0.5) * width, height / 2, 0]);
  }, [width, height]);
  useFrame((_, raw) => {
    if (start && t.current < 9) t.current += Math.min(raw, 0.05);
    const s = t.current;
    const cue = (n: number, when: number, play: () => void) => {
      if (said.current === n && s >= when && s < 9) (said.current += 1), play();
    };
    cue(0, 0.7, () => sfx('relay', { pitch: 1.5 }));
    cue(1, 1.5, () => sfx('power', { gain: 0.5, pitch: 0.8 }));
    cue(2, 1.72, () => sfx('press', { pitch: 0.5 }));
    const open = THREE.MathUtils.smoothstep(s, 0.7, 0.85);
    bow.current!.position.y = 0.16 * open;
    bow.current!.rotation.y = -0.9 * THREE.MathUtils.smoothstep(s, 0.85, 1.05);
    // off the bars, down to the table, one bounce
    const f = Math.max(0, s - 1.15);
    const drop = height * 0.62 + position[1] - 0.42;
    const fallen = 4.6 * f * f;
    const y = fallen < drop ? -fallen : -drop + Math.max(0, Math.sin(Math.min(1, (f - Math.sqrt(drop / 4.6)) / 0.26) * Math.PI)) * 0.22;
    const down = Math.min(1, fallen / drop);
    lock.current!.position.set(-1.7 * Math.min(1, f * 1.6), height * 0.62 + y, 0.2 + 0.75 * down);
    lock.current!.rotation.set(-1.2 * down, 0, -0.35 * down);
    const sink = THREE.MathUtils.clamp((s - 1.5) / 1.3, 0, 1);
    bars.current!.position.y = -(height + 0.16) * sink * sink * (3 - 2 * sink);
    bars.current!.visible = sink < 1;
  });
  return (
    <group position={[...position]}>
      <group ref={bars}>
        <Rows at={at} size={[0.07, height, 0.07]} mat="brass" tint="#b8924e" bevel={0.02} />
        {[0.12, height * 0.62, height].map((y) => (
          <Block key={y} mat="brass" size={[width + 0.12, 0.12, 0.14]} position={[0, y, 0]} bevel={0.03} />
        ))}
      </group>
      <group ref={lock}>
        <group ref={bow}>
          <mesh geometry={shackle} material={material('steel')} position={[0, 0.2, 0]} castShadow />
        </group>
        <Block mat="brass" tint="#e0b562" size={[1.34, 0.86, 0.34]} position={[0, -0.28, 0]} bevel={0.1} />
        <Engraving text={holders.slice(-2).join(' ')} height={0.4} color="#3a2408" weight={700} position={[0, -0.12, 0.175]} />
        <mesh material={material('blackSteel')} position={[0, -0.5, 0.165]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.03, 20]} />
        </mesh>
      </group>
    </group>
  );
}
