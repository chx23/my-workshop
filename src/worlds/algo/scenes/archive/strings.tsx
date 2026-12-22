import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';

/** Cords, threads and things that come in from the wings. */

const plugGeometry = new THREE.CylinderGeometry(0.1, 0.12, 0.22, 20);

/** A patch cord from one socket to another, slack enough to arch over what lies between. */
export function Cord({ from, to, color, lift = 0.35, width = 0.05 }: { from: V3; to: V3; color: string; /** Height of the arch, per unit of distance. */ lift?: number; width?: number }) {
  const key = `${from.join()}|${to.join()}`;
  const geometry = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const far = a.distanceTo(b);
    const up = Math.min(2.6, 0.5 + far * lift);
    const mid = a.clone().lerp(b, 0.5);
    const curve = new THREE.CubicBezierCurve3(a, a.clone().lerp(mid, 0.35).add(new THREE.Vector3(0, up * 1.25, up * 0.2)), b.clone().lerp(mid, 0.35).add(new THREE.Vector3(0, up * 1.25, up * 0.2)), b);
    return new THREE.TubeGeometry(curve, 36, width, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lift, width]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <mesh geometry={geometry} material={material('plastic', color)} castShadow raycast={() => null} />
      {[from, to].map((p, i) => (
        <mesh key={i} geometry={plugGeometry} material={material('brass')} position={[...p]} castShadow raycast={() => null} />
      ))}
    </group>
  );
}

const up = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
/** Lays a unit cylinder (along y) between two points. */
export function stretch(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  dir.subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  mesh.position.lerpVectors(a, b, 0.5);
  mesh.quaternion.setFromUnitVectors(up, dir.divideScalar(len));
  mesh.scale.set(1, len, 1);
}

/** Fittings of one act: they come from `from` when it begins and go back when it ends. */
export function Wing({ on, from, children }: { on: boolean; from: V3; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(on ? 1 : 0, 55, 14);
  const [there, setThere] = useState(on);
  useEffect(() => {
    if (on) return setThere(true);
    const t = window.setTimeout(() => setThere(false), stageBridge.motionReduced() ? 0 : 900);
    return () => window.clearTimeout(t);
  }, [on]);
  useFrame(() => {
    const away = 1 - k.current;
    ref.current!.position.set(from[0] * away, from[1] * away, from[2] * away);
    ref.current!.visible = k.current > 0.01;
  });
  return <group ref={ref}>{on || there ? children : null}</group>;
}
