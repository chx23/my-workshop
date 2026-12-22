import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { PowStep } from '../../engine/rsa.ts';
import { Plate, Print } from '../kit.tsx';

/**
 * An exponent cut into a key: a tall tooth multiplies once, a low one squares. Pushing the lock along the
 * key takes the teeth one after another, and the hand on the door makes each of their moves.
 */

const bow = new THREE.TorusGeometry(0.5, 0.14, 18, 48);
const shaft = new THREE.CylinderGeometry(0.13, 0.13, 1, 22).rotateZ(Math.PI / 2);
const cuffRing = new THREE.TorusGeometry(0.34, 0.12, 16, 40).rotateY(Math.PI / 2);

export function KeyRail({ position, teeth, done, name, base, live, tint, onTooth }: {
  position: V3;
  teeth: readonly PowStep[];
  /** Teeth already taken, or null when the hand has left the way of this key. */
  done: number | null;
  name: string;
  base: number;
  live: boolean;
  tint: string;
  onTooth: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const cuff = useRef<THREE.Group>(null);
  const n = teeth.length;
  const pitch = Math.min(0.98, 5.7 / Math.max(1, n));
  const span = pitch * n;
  const x0 = -span / 2 - 0.42;
  /* the lock stands in the gap behind the last tooth it took */
  const place = (k: number) => (k === 0 ? x0 : x0 + 0.42 + k * pitch);
  const count = done ?? 0;
  const on = live && done !== null && done < n;
  const { hot, handlers } = useHot(on, 'ew-resize');
  const start = useBenchDrag(on);
  const x = useSpring(place(count), 200, 21);
  useFrame(() => {
    cuff.current!.position.x = x.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), e.point);
    let from: number | null = null;
    let sent = 0;
    start(e, {
      plane,
      move(p) {
        const at = g.worldToLocal(p.clone()).x;
        from ??= at;
        while (sent < n - count && at - from > place(count + sent + 1) - place(count) - pitch * 0.35) {
          sent += 1;
          onTooth();
        }
      },
      finish(commit) {
        if (commit && sent === 0) onTooth();
      },
    });
  };
  return (
    <group ref={root} position={[...position]}>
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" size={[0.2, 0.62, 0.5]} position={[s * (span / 2 + 0.22), -0.44, -0.05]} bevel={0.05} />
      ))}
      <mesh geometry={shaft} material={material('brass', tint)} scale={[span + 0.7, 1, 1]} castShadow />
      <group position={[span / 2 + 0.85, 0, 0]}>
        <mesh geometry={bow} material={material('brass', tint)} castShadow />
        <Print text={name} height={0.44} weight={700} glow color="#ffe2a8" position={[0, 0, 0.16]} />
      </group>
      {teeth.map((t, i) => {
        const tall = t.op === 'mul';
        const lit = done !== null && i < done;
        const h = tall ? 0.94 : 0.6;
        return (
          <group key={i} position={[x0 + 0.42 + (i + 0.5) * pitch, 0, 0]}>
            <Block mat="ceramic" tint={lit ? '#ffc765' : tint} size={[pitch * 0.84, h, 0.2]} position={[0, h / 2 + 0.05, 0]} bevel={0.03} />
            <Print text={tall ? `×${base}` : '平方'} height={pitch > 0.6 ? 0.44 : 0.36} weight={700} color={lit ? '#3a1f04' : '#10161f'} position={[0, h / 2 + 0.06, 0.105]} />
            <Print text={String(t.k)} height={0.36} glow weight={700} color={lit ? '#ffd27a' : '#93a3b8'} position={[0, -0.34, 0.1]} />
          </group>
        );
      })}
      <group ref={cuff}>
        <group {...handlers} onPointerDown={on ? down : undefined}>
          <mesh geometry={cuffRing} material={material('steel', hot ? '#e6f0ff' : '#aebccd')} castShadow />
          <Block mat="steel" tint={hot ? '#e6f0ff' : '#aebccd'} size={[0.2, 0.44, 0.24]} position={[0, -0.6, 0.1]} bevel={0.05} />
          <mesh visible={false} position={[0, 0, 0.1]}>
            <boxGeometry args={[0.95, 2, 0.8]} />
          </mesh>
        </group>
      </group>
      <Plate text={done === null ? '指针离开了钥匙的路，先回到 1' : done === n ? `走完 ${teeth.at(-1)?.k} 次方` : '把锁环推过钥匙，过一个齿走一步'} position={[0, -0.98, 0.3]} rotation={[-0.3, 0, 0]} width={4.7} height={0.4} size={0.36} color={done === null ? '#ff9a7c' : done === n ? '#8df0b4' : undefined} />
    </group>
  );
}
