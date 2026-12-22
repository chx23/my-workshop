import { useMemo } from 'react';
import * as THREE from 'three';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { ROOM } from './layout.ts';
import { Rows } from './Studio.tsx';

/** A pill with straight shoulders, as the great ribbon microphones have. */
function pill(w: number, h: number, depth: number, bevel: number) {
  const s = new THREE.Shape(), c = w * 0.34;
  s.moveTo(-w / 2, -h / 2 + c);
  s.lineTo(-w / 2, h / 2 - c);
  s.quadraticCurveTo(-w / 2, h / 2 - c * 0.35, -w / 2 + c, h / 2);
  s.lineTo(w / 2 - c, h / 2);
  s.quadraticCurveTo(w / 2, h / 2 - c * 0.35, w / 2, h / 2 - c);
  s.lineTo(w / 2, -h / 2 + c);
  s.quadraticCurveTo(w / 2, -h / 2 + c * 0.35, w / 2 - c, -h / 2);
  s.lineTo(-w / 2 + c, -h / 2);
  s.quadraticCurveTo(-w / 2, -h / 2 + c * 0.35, -w / 2, -h / 2 + c);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 14 }).translate(0, 0, -depth / 2);
}

/** A ribbon microphone in its yoke, on a heavy stand. The origin is the middle of the capsule. */
export function Microphone({ position, rotation, onPress, live = false }: { position: V3; rotation?: V3; onPress?: () => void; live?: boolean }) {
  const { shell, core, yoke } = useParts(() => {
    const path = new THREE.CatmullRomCurve3([[-0.86, 0.1, 0], [-0.88, -0.6, 0], [-0.7, -1.25, 0], [-0.25, -1.62, 0], [0.25, -1.62, 0], [0.7, -1.25, 0], [0.88, -0.6, 0], [0.86, 0.1, 0]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
    return { shell: pill(1.24, 2.3, 0.5, 0.07), core: pill(1.02, 2.06, 0.6, 0.05), yoke: new THREE.TubeGeometry(path, 40, 0.055, 12) };
  });
  const slats = useMemo(() => Array.from({ length: 15 }, (_, i) => [0, -0.94 + i * 0.134, 0.36] as const).filter(([, y]) => Math.abs(y) > 0.17), []);
  const base = ROOM.floor - position[1];
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} onClick={onPress ? (e) => (e.stopPropagation(), e.delta < 6 && onPress()) : undefined}>
      <mesh geometry={shell} material={material('steel', '#c3c6c9')} castShadow receiveShadow />
      <mesh geometry={core} material={material('blackSteel', '#1c1d20')} />
      <Rows at={slats} size={[1.0, 0.062, 0.06]} mat="steel" tint="#d4d6d8" bevel={0.02} />
      {[-0.34, 0, 0.34].map((x) => (
        <Block key={x} mat="steel" tint="#d4d6d8" size={[0.05, 1.9, 0.05]} position={[x, 0, 0.35]} bevel={0.02} cast={false} />
      ))}
      <Block mat="brass" size={[1.3, 0.3, 0.86]} position={[0, 0, 0]} bevel={0.05} />
      <mesh position={[0, 0, 0.435]}>
        <circleGeometry args={[0.08, 24]} />
        <meshBasicMaterial color={live ? '#ff5b46' : '#4c2a1c'} toneMapped={false} />
      </mesh>
      <mesh geometry={yoke} material={material('steel')} castShadow />
      {[-1, 1].map((s) => (
        <mesh key={s} material={material('brass')} position={[s * 0.8, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.2, 20]} />
        </mesh>
      ))}
      <mesh material={material('steel')} position={[0, (base - 1.6) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.075, -base - 1.6, 16]} />
      </mesh>
      <mesh material={material('brass')} position={[0, -2.1, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 0.34, 20]} />
      </mesh>
      <mesh material={material('iron')} position={[0, base + 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.95, 1.1, 0.24, 48]} />
      </mesh>
    </group>
  );
}
