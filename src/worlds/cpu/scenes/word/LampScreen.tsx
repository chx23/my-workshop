import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { PALETTE_16 } from '../../engine/isa.ts';

/** The 16 × 16 screen: one cell of memory behind every lamp. A lamp flares when its cell is written. */

const pixelMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const OFF = new THREE.Color('#1b2226');
const LIT = PALETTE_16.map((c, i) => (i === 0 ? OFF : new THREE.Color(c).multiplyScalar(1.35)));

export function screenSpot(i: number, size: number): V3 {
  const p = size / 16;
  return [((i % 16) - 7.5) * p, (7.5 - Math.floor(i / 16)) * p, 0.06];
}

export function LampScreen({ position, size, pixels, picked, onPick, stagger = 0 }: { position: V3; size: number; pixels: ArrayLike<number>; picked?: number; onPick?: (i: number) => void; stagger?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { handlers } = useHot(Boolean(onPick));
  const p = size / 16;
  const shown = useRef<number[]>([]);
  const heat = useRef(new Float32Array(256));
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color(), white: new THREE.Color('#fff6dd').multiplyScalar(2) }), []);
  useLayoutEffect(() => {
    for (let i = 0; i < 256; i += 1) {
      const s = screenSpot(i, size);
      ref.current!.setMatrixAt(i, tmp.m.makeTranslation(s[0], s[1], s[2]));
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [size, tmp]);
  useLayoutEffect(() => {
    const first = shown.current.length === 0;
    let k = 0;
    for (let i = 0; i < 256; i += 1) {
      const v = pixels[i] ?? 0;
      if (!first && v !== shown.current[i] && v !== 0) heat.current[i] = stageBridge.motionReduced() ? 0 : 1 + (k += stagger);
      shown.current[i] = v;
      ref.current!.setColorAt(i, LIT[v] ?? OFF);
    }
    ref.current!.instanceColor!.needsUpdate = true;
  }, [pixels, stagger]);
  useFrame((_, dt) => {
    let busy = false;
    for (let i = 0; i < 256; i += 1) {
      if (heat.current[i] <= 0) continue;
      busy = true;
      heat.current[i] = Math.max(0, heat.current[i] - Math.min(dt, 0.05) * 2.2);
      const h = heat.current[i];
      ref.current!.setColorAt(i, h > 1 ? OFF : tmp.c.copy(LIT[shown.current[i]] ?? OFF).lerp(tmp.white, h));
    }
    if (busy) ref.current!.instanceColor!.needsUpdate = true;
  });
  const at = picked === undefined ? null : screenSpot(picked, size);
  return (
    <group position={[...position]}>
      <Block mat="steel" size={[size + 0.34, size + 0.34, 0.12]} position={[0, 0, -0.06]} bevel={0.06} />
      <Block mat="blackSteel" size={[size + 0.16, size + 0.16, 0.1]} position={[0, 0, -0.02]} bevel={0.04} />
      <instancedMesh
        ref={ref}
        args={[blockGeometry(p * 0.86, p * 0.86, 0.06, p * 0.2), pixelMaterial, 256]}
        {...handlers}
        onClick={
          onPick &&
          ((e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            if (e.delta > 6 || e.instanceId === undefined) return;
            sfx('pixel');
            onPick(e.instanceId);
          })
        }
      />
      {at ? (
        <mesh position={[at[0], at[1], 0.12]} rotation={[0, 0, Math.PI / 4]}>
          <ringGeometry args={[p * 0.66, p * 0.84, 4]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
