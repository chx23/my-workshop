import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { Block, blockGeometry, type DisplayLine } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material, type MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** Many equal parts of one material in a single draw call. The geometry is shared: do not dispose it. */
export function Many({ at, geometry, mat, tint, cast = true, turn }: { at: readonly V3[]; geometry: THREE.BufferGeometry; mat: MaterialName; tint?: string; cast?: boolean; turn?: V3 }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0])));
    const one = new THREE.Vector3(1, 1, 1);
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.compose(new THREE.Vector3(...p), q, one)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at, turn]);
  return <instancedMesh key={at.length} ref={ref} args={[geometry, material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

export function Blocks({ at, size, mat, tint, bevel = 0.03, cast }: { at: readonly V3[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  return <Many at={at} geometry={blockGeometry(size[0], size[1], size[2], bevel)} mat={mat} tint={tint} cast={cast} />;
}

const screw = new THREE.CylinderGeometry(0.075, 0.085, 0.05, 18).rotateX(Math.PI / 2);
/** Screw heads on a plate that faces +z. */
export function Screws({ at }: { at: readonly V3[] }) {
  return <Many at={at} geometry={screw} mat="brass" tint="#a98747" cast={false} />;
}

/** Four corners of a plate, `inset` from its edges. */
export const corners = (w: number, h: number, z: number, inset = 0.16): V3[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [sx * (w / 2 - inset), sy * (h / 2 - inset), z] as const));

/** A brass-framed black plate with lit lettering. Matt, so a plate that leans back does not mirror the lamps. */
export function LitPlate({ position, width, height, lines, align = 'center' }: { position: V3; width: number; height: number; lines: readonly DisplayLine[]; align?: 'left' | 'center' }) {
  const gap = 0.05;
  let y = (lines.reduce((s, l) => s + l.size, 0) + (lines.length - 1) * gap) / 2;
  return (
    <group position={[...position]}>
      <Block mat="brass" size={[width + 0.16, height + 0.16, 0.1]} bevel={0.03} />
      <mesh material={LIT.ink} position={[0, 0, 0.052]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {lines.map((l, i) => {
        const mid = y - l.size / 2;
        y -= l.size + gap;
        return <Engraving key={i} glow text={l.text} height={l.size} color={l.color ?? '#ffc777'} align={align} position={[align === 'left' ? -width / 2 + 0.1 : 0, mid, 0.056]} />;
      })}
    </group>
  );
}

/** Light that comes out of an object. Shared constants: nothing new is compiled while playing. */
export const LIT = {
  red: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3a1c').multiplyScalar(1.5), toneMapped: false }),
  cold: new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9dcf4').multiplyScalar(0.6), toneMapped: false }),
  amber: new THREE.MeshBasicMaterial({ color: '#ffb347', toneMapped: false }),
  ink: new THREE.MeshBasicMaterial({ color: '#0b0908' }),
} as const;
