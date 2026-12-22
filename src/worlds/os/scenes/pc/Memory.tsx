import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { O02_PIDS } from '../../levels/O02.runtime.ts';
import { taskTint } from '../parts.tsx';
import { CHIP_GAP, STICK_X, STICK_Z } from './layout.ts';
import { CHIPS, CHIP_BITS, STICKS } from './pcMath.ts';

const TILT = -0.62;
const H = 0.98;
const COLS = 16;
const ROWS = CHIP_BITS / COLS;
const DOT = 0.043;
const dotGeometry = new THREE.PlaneGeometry(DOT * 0.78, DOT * 0.94);
const dotMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const TONES = ['#1a2424', '#a2ffcb', '#ffac88', '#2f7a5c', '#8a4a34'].map((c) => new THREE.Color(c));
const FLASH = new THREE.Color('#ffffff');
export const chipX = (chip: number) => STICK_X + (chip - (CHIPS - 1) / 2) * CHIP_GAP;
/** Middle of a chip's face in the room. */
export const chipPoint = (stick: number, chip: number, out: THREE.Vector3) => out.set(chipX(chip), 0.24 + Math.cos(TILT) * H * 0.5, STICK_Z[stick] + Math.sin(TILT) * H * 0.5);

/** Every bit of the three sticks. A dot that turns on flashes white, then settles in its colour. */
function Dots({ dots }: { dots: Uint8Array }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = STICKS.length * CHIPS * CHIP_BITS;
  const heat = useMemo(() => new Float32Array(n), [n]);
  const shown = useRef<Uint8Array>(new Uint8Array(n));
  const hot = useRef(false);
  const c = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const face = new THREE.Matrix4().makeRotationX(TILT);
    for (let i = 0; i < n; i += 1) {
      const stick = Math.floor(i / (CHIPS * CHIP_BITS));
      const chip = Math.floor(i / CHIP_BITS) % CHIPS;
      const k = i % CHIP_BITS;
      const x = chipX(chip) + ((k % COLS) - (COLS - 1) / 2) * DOT;
      const y = ((ROWS - 1) / 2 - Math.floor(k / COLS)) * DOT * 1.3 + H * 0.54;
      m.makeTranslation(0, 0.24, STICK_Z[stick]).multiply(face).multiply(new THREE.Matrix4().makeTranslation(x, y, 0.127));
      ref.current!.setMatrixAt(i, m);
      ref.current!.setColorAt(i, TONES[0]);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [n]);
  useLayoutEffect(() => {
    const still = stageBridge.motionReduced();
    for (let i = 0; i < n; i += 1) {
      if (dots[i] === shown.current[i]) continue;
      if ((dots[i] === 1 || dots[i] === 2) && !still) heat[i] = 1;
      ref.current!.setColorAt(i, c.copy(TONES[dots[i]]));
    }
    shown.current = dots;
    hot.current = true;
    ref.current!.instanceColor!.needsUpdate = true;
  }, [dots, n, heat, c]);
  useFrame((_, dt) => {
    if (!hot.current) return;
    let any = false;
    for (let i = 0; i < n; i += 1) {
      if (heat[i] <= 0) continue;
      heat[i] = Math.max(0, heat[i] - dt * 1.7);
      any ||= heat[i] > 0;
      ref.current!.setColorAt(i, c.copy(TONES[shown.current[i]]).lerp(FLASH, heat[i] * 0.8));
    }
    ref.current!.instanceColor!.needsUpdate = true;
    hot.current = any;
  });
  return <instancedMesh ref={ref} args={[dotGeometry, dotMaterial, n]} />;
}

/** Gold fingers along the lower edge of the three sticks, and the leads of every chip. */
function Pins() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const per = 58;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const face = new THREE.Matrix4().makeRotationX(TILT);
    for (let s = 0; s < 3; s += 1)
      for (let i = 0; i < per; i += 1)
        ref.current!.setMatrixAt(s * per + i, m.makeTranslation(0, 0.24, STICK_Z[s]).multiply(face).multiply(new THREE.Matrix4().makeTranslation(STICK_X + (i - (per - 1) / 2) * 0.115, 0.075, 0.04)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, per * 3]} material={material('brass')}>
      <boxGeometry args={[0.07, 0.15, 0.03]} />
    </instancedMesh>
  );
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;

/** A brass clip on a chip: this block belongs to a process while it lives. */
function Clip({ index, on }: { index: number; on: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(on ? 1 : 0, 150, 15);
  useFrame(() => {
    ref.current!.visible = k.current > 0.02;
    ref.current!.position.set(chipX(index * 2 + 0.5), H * 0.52 + (1 - k.current) * 0.8, 0.17);
    ref.current!.scale.setScalar(Math.max(0.001, k.current));
  });
  return (
    <group ref={ref} visible={false}>
      <Block mat="enamel" tint={taskTint(index)} size={[1.5, 0.62, 0.07]} bevel={0.05} />
      <Engraving text={O02_PIDS[index]} mono weight={700} height={0.5} color="#fff6e2" position={[0, 0, 0.04]} />
    </group>
  );
}

export function Memory({ dots, live, ask, chosen, wrong, owners, onPick }: {
  dots: Uint8Array;
  live: boolean;
  /** The sticks themselves are an answer to the first question. */
  ask: boolean;
  chosen: boolean;
  wrong: boolean;
  /** Processes that own a block right now. */
  owners: readonly string[];
  onPick: () => void;
}) {
  const { hot, handlers } = useHot(live && ask);
  const len = CHIPS * CHIP_GAP + 0.16;
  return (
    <group>
      <group {...handlers} onClick={live && ask ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPick()) : undefined}>
        {STICKS.map((addr, s) => (
          <group key={addr} position={[0, 0, STICK_Z[s]]}>
            {/* slot with its two latches */}
            <Block mat="plastic" tint="#1d2126" size={[len + 0.5, 0.3, 0.36]} position={[STICK_X, 0.15, 0]} bevel={0.04} />
            {[-1, 1].map((e) => (
              <Block key={e} mat="ceramic" tint="#d8d2c2" size={[0.2, 0.62, 0.26]} position={[STICK_X + e * (len / 2 + 0.2), 0.34, -0.1]} rotation={[-0.3, 0, e * -0.12]} bevel={0.05} />
            ))}
            <group position={[0, 0.24, 0]} rotation={[TILT, 0, 0]}>
              <Block mat="plastic" tint={hot || chosen ? '#1f6b4d' : '#17503a'} size={[len, H, 0.07]} position={[STICK_X, H / 2, 0]} bevel={0.02} />
              {Array.from({ length: CHIPS }, (_, i) => (
                <Block key={i} mat="plastic" tint="#0c0f11" size={[CHIP_GAP - 0.07, 0.62, 0.1]} position={[chipX(i), H * 0.54, 0.07]} bevel={0.025} cast={false} />
              ))}
              {addr === 0x180 ? O02_PIDS.map((p, i) => <Clip key={p} index={i} on={owners.includes(p)} />) : null}
            </group>
            <group position={[STICK_X - len / 2 - 0.86, 0.42, 0.2]} rotation={[-0.55, 0, 0]}>
              <Block mat="paper" tint="#d8ccb0" size={[1.14, 0.46, 0.05]} bevel={0.02} />
              <Engraving text={hex(addr)} mono weight={700} height={0.4} color="#1a1208" position={[0, 0, 0.03]} />
            </group>
          </group>
        ))}
      </group>
      <Pins />
      <Dots dots={dots} />
      <group position={[STICK_X, 0.3, 0.28]} rotation={[-0.62, 0, 0]}>
        <Block mat="enamel" tint={wrong ? '#7a2d24' : chosen ? '#2f5a40' : '#1b2a2a'} size={[2.6, 0.46, 0.06]} bevel={0.03} />
        <Engraving text="内存（RAM）" height={0.36} color="#efe5cb" position={[0, 0, 0.035]} />
      </group>
    </group>
  );
}
