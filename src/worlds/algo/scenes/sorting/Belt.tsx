import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { Rows, type At } from '../archive/parts.tsx';

const up = new THREE.Vector3(0, 1, 0);

/**
 * A rubber belt between two points, in a painted steel frame. `run` is how far it has been
 * driven, so its ribs move exactly as far as what lies on it.
 */
export function Belt({ from, to, width = 1.3, run = 0, legs = 3 }: { from: V3; to: V3; width?: number; run?: number; legs?: number }) {
  const key = `${from.join()}|${to.join()}`;
  const { mid, turn, long, feet } = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const x = b.clone().sub(a);
    const length = x.length();
    x.normalize();
    const z = new THREE.Vector3().crossVectors(x, up).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    const f: { at: V3; h: number }[] = [];
    for (let i = 0; i < legs; i += 1) {
      const p = a.clone().lerp(b, (i + 0.5) / legs);
      f.push({ at: [p.x, p.y / 2 - 0.1, p.z], h: Math.max(0.1, p.y - 0.2) });
    }
    return { mid: a.clone().lerp(b, 0.5), turn: q, long: length, feet: f };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, legs]);
  const texture = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 64;
    el.height = 16;
    const c = el.getContext('2d')!;
    c.fillStyle = '#4a4742';
    c.fillRect(0, 0, 64, 16);
    c.fillStyle = '#2b2925';
    c.fillRect(0, 0, 10, 16);
    c.fillStyle = '#6b665c';
    c.fillRect(10, 0, 3, 16);
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(long / 0.42, 1);
    t.anisotropy = 8;
    return t;
  }, [long]);
  useEffect(() => () => texture.dispose(), [texture]);
  const s = useSpring(run, 40, 12);
  useFrame(() => {
    texture.offset.x = -(s.current / 0.42) % 1;
  });
  const rollers = useMemo(() => {
    const out: At[] = [];
    for (let x = -long / 2 + 0.2; x < long / 2; x += 0.7) out.push([x, -0.12, 0]);
    return out;
  }, [long]);
  return (
    <group>
      <group position={mid} quaternion={turn}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[long, width]} />
          <meshStandardMaterial map={texture} roughness={0.8} />
        </mesh>
        <Block mat="blackSteel" size={[long, 0.14, width - 0.04]} position={[0, -0.09, 0]} bevel={0.03} />
        <Rows at={rollers} size={[0.14, 0.14, width + 0.16]} mat="steel" bevel={0.06} cast={false} />
        {[-1, 1].map((d) => (
          <Block key={d} mat="enamel" tint="#5d7f86" size={[long + 0.1, 0.26, 0.09]} position={[0, -0.02, d * (width / 2 + 0.06)]} bevel={0.03} />
        ))}
      </group>
      {feet.map(({ at, h }, i) =>
        [-1, 1].map((d) => <Block key={`${i}${d}`} mat="enamel" tint="#4f6d74" size={[0.12, h, 0.12]} position={[at[0], at[1], at[2] + d * (width / 2 - 0.02)]} bevel={0.03} />)
      )}
    </group>
  );
}
