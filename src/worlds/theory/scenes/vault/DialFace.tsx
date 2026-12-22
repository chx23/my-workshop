import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { MOD } from '../../levels/T05.runtime.ts';
import { Plate, Press, Print } from '../kit.tsx';

/**
 * The face on the vault door: n cells, one hand. A product of any size is a length of cord wound round
 * the face; where the hand comes to rest is what is left over.
 */

const TURN = Math.PI * 2;
const R = 2.55;
const face = new THREE.CircleGeometry(R, 120);
const rim = new THREE.TorusGeometry(R + 0.04, 0.085, 14, 120);
const cell = new THREE.PlaneGeometry(0.115, 0.3);
const tick = new THREE.PlaneGeometry(0.022, 0.34);
const smear = new THREE.RingGeometry(0.95, 2.0, 90);
const enamel = new THREE.MeshStandardMaterial({ color: '#141d28', roughness: 0.55, metalness: 0.15, envMapIntensity: 0.5 });
const cellMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const tickMaterial = new THREE.MeshBasicMaterial({ color: '#9fb2c8', toneMapped: false });
const handBlade = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.1, 0.5);
  s.lineTo(0.1, 0.5);
  s.lineTo(0.055, 1.72);
  s.lineTo(0, 2.12);
  s.lineTo(-0.055, 1.72);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
})();
const collar = new THREE.TorusGeometry(0.88, 0.13, 16, 64);
const teeth = new THREE.BoxGeometry(0.06, 0.16, 0.2);
const boss = new THREE.CylinderGeometry(0.76, 0.8, 0.14, 64).rotateX(Math.PI / 2);
const grip = new THREE.SphereGeometry(0.19, 26, 20);

const at = (cells: number, r: number): readonly [number, number] => [Math.sin((cells / MOD) * TURN) * r, Math.cos((cells / MOD) * TURN) * r];

/** Every tenth cell is numbered; the last number keeps clear of the 0 it would run into. */
const NUMBERED = Array.from({ length: Math.ceil(MOD / 10) }, (_, i) => i * 10).filter((n) => MOD - n >= 4);

const OFF = new THREE.Color('#2b3b4e');
const LAND = new THREE.Color('#ffb84d');
const PASSED = new THREE.Color('#6a5330');
const START = new THREE.Color('#5fb2ff');

function Cells({ value, from }: { value: number | null; from: number | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const ticks = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < MOD; i += 1) {
      const [x, y] = at(i, 2.32);
      q.setFromAxisAngle(axis, (-i / MOD) * TURN);
      ref.current!.setMatrixAt(i, m.compose(p.set(x, y, 0.012), q, one));
      const [tx, ty] = at(i + 0.5, 2.32);
      q.setFromAxisAngle(axis, (-(i + 0.5) / MOD) * TURN);
      ticks.current!.setMatrixAt(i, m.compose(p.set(tx, ty, 0.014), q, one));
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ticks.current!.instanceMatrix.needsUpdate = true;
  }, []);
  useLayoutEffect(() => {
    for (let i = 0; i < MOD; i += 1) ref.current!.setColorAt(i, i === value ? LAND : i === from ? START : i % 10 === 0 ? PASSED : OFF);
    ref.current!.instanceColor!.needsUpdate = true;
  }, [value, from]);
  return (
    <>
      <instancedMesh ref={ref} args={[cell, cellMaterial, MOD]} />
      <instancedMesh ref={ticks} args={[tick, tickMaterial, MOD]} />
    </>
  );
}

export interface Spin {
  /** Changes with every move, so that the same number twice still turns the hand. */
  readonly id: string;
  /** Where it ends. */
  readonly value: number;
  /** Cells it passes on the way, whole turns included; null: it goes straight there. */
  readonly cells: number | null;
}

/**
 * Follows a Spin. `cells` is the running count of everything the hand has passed, for whatever else is
 * geared to it; the returned flag is true while it turns.
 */
export function useSpin(spin: Spin, out?: RefObject<number>) {
  const goal = useRef(spin.value);
  const now = useRef(spin.value);
  const seen = useRef(spin.id);
  const [rolling, setRolling] = useState(false);
  if (seen.current !== spin.id) {
    seen.current = spin.id;
    if (spin.cells === null) goal.current = Math.floor(goal.current / MOD) * MOD + spin.value;
    else goal.current += spin.cells;
  }
  const speed = useRef(0);
  const heard = useRef(0);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const d = goal.current - now.current;
    const before = now.current;
    if (stageBridge.motionReduced() || Math.abs(d) < 0.03) now.current = goal.current;
    else now.current += Math.sign(d) * Math.min(Math.abs(d), Math.abs(d) * (1 - Math.exp(-dt * 3.9)) + dt * 2.2);
    speed.current = Math.abs(now.current - before) / Math.max(dt, 1e-4);
    // every cell clicks past; when they run together the ear gets one in many
    heard.current += dt;
    if (Math.floor(before) !== Math.floor(now.current) && heard.current > 0.045) {
      heard.current = 0;
      sfx('tick', { gain: 0.28, pitch: 0.8 + Math.min(0.9, speed.current / 1400) });
    }
    if (out) out.current = now.current;
    const busy = now.current !== goal.current;
    if (busy !== rolling) setRolling(busy);
  });
  return { now, speed, rolling };
}

export function DialFace({ spin, from, base, live, canMul, canSquare, onMul, onSquare, cells, showValue = true, size = 1 }: {
  spin: Spin;
  /** The number that is being locked or opened, marked in blue. */
  from: number | null;
  /** What one pull of the hand multiplies by. */
  base: number | null;
  live: boolean;
  canMul: boolean;
  canSquare: boolean;
  onMul: () => void;
  onSquare: () => void;
  cells?: RefObject<number>;
  showValue?: boolean;
  size?: number;
}) {
  const { now, speed, rolling } = useSpin(spin, cells);
  const root = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Group>(null);
  const tag = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  const pull = useRef(0);
  const blurred = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffc877', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  useLayoutEffect(() => () => blurred.dispose(), [blurred]);
  const on = live && canMul;
  const { hot, handlers } = useHot(on, 'grab');
  const start = useBenchDrag(on);
  useFrame(() => {
    const a = (now.current / MOD) * TURN + pull.current;
    hand.current!.rotation.z = -a;
    tag.current!.rotation.z = a;
    ring.current!.rotation.z = -a * 0.31;
    blurred.opacity = Math.min(0.12, speed.current / 12000);
  });
  /* wound up by hand, let go, and it runs */
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), e.point);
    let last: number | null = null;
    let sum = 0;
    let far = 0;
    let clicked = 0;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const a = Math.atan2(q.x, q.y);
        if (last !== null) {
          let d = a - last;
          if (d > Math.PI) d -= TURN;
          if (d < -Math.PI) d += TURN;
          sum += d;
          far = Math.max(far, Math.abs(sum));
        }
        last = a;
        pull.current = THREE.MathUtils.clamp(sum, -0.15, 1.5);
        const c = Math.floor(pull.current / 0.12);
        if (c !== clicked) {
          clicked = c;
          sfx('tick', { gain: 0.4, pitch: 0.7 });
        }
      },
      finish(commit) {
        const go = commit && (far < 0.06 || sum > 0.2);
        pull.current = 0;
        if (!go) return;
        sfx('relay', { pitch: 0.8 });
        onMul();
      },
    });
  };
  return (
    <group ref={root} scale={size}>
      <mesh geometry={face} material={enamel} position={[0, 0, 0.002]} receiveShadow />
      <mesh geometry={rim} material={material('brass')} />
      <Cells value={rolling ? null : Math.round(spin.value)} from={from} />
      {NUMBERED.map((n) => {
        const [x, y] = at(n, 1.93);
        return <Print key={n} text={String(n)} height={0.42} weight={700} glow color={n === spin.value && !rolling ? '#ffc877' : '#d5e2f2'} position={[x, y, 0.02]} />;
      })}
      <mesh geometry={smear} material={blurred} position={[0, 0, 0.04]} />
      <group ref={hand} position={[0, 0, 0.12]}>
        <mesh geometry={handBlade} material={material('brass', hot ? '#ffd98f' : '#e2b566')} castShadow />
        <group {...handlers} onPointerDown={on ? down : undefined}>
          <mesh geometry={grip} material={material('copper', hot ? '#ffc58a' : undefined)} position={[0, 1.42, 0.12]} castShadow />
          <mesh visible={false} position={[0, 1.45, 0.1]}>
            <boxGeometry args={[0.72, 1.3, 0.4]} />
          </mesh>
          {base !== null && !rolling ? (
            <group position={[0, 1.42, 0.36]}>
              <group ref={tag}>
                <Plate text={`×${base}`} width={0.92} height={0.42} size={0.42} color={on ? '#ffd27a' : '#8a94a3'} />
              </group>
            </group>
          ) : (
            <group ref={tag} />
          )}
        </group>
      </group>
      <Press onPress={onSquare} disabled={!live || !canSquare} sound="relay">
        {(over) => (
          <>
            <group ref={ring} position={[0, 0, 0.18]}>
              <mesh geometry={collar} material={material('brass', over ? '#ffd98f' : undefined)} castShadow />
              {Array.from({ length: 28 }, (_, i) => (
                <mesh key={i} geometry={teeth} material={material('brass', over ? '#ffd98f' : undefined)} position={[Math.sin((i / 28) * TURN) * 1.0, Math.cos((i / 28) * TURN) * 1.0, 0]} rotation={[0, 0, (-i / 28) * TURN]} />
              ))}
            </group>
            <mesh geometry={boss} material={material('blackSteel')} position={[0, 0, 0.18]} castShadow />
            <Print text={showValue && !rolling ? String(Math.round(spin.value)) : '转'} height={0.92} weight={700} glow color="#ffd27a" position={[0, 0.12, 0.27]} />
            <Print text={canSquare ? '按这里平方' : '指针停在'} height={0.3} glow color={over ? '#fff0cf' : '#a9b9cc'} position={[0, -0.42, 0.27]} />
          </>
        )}
      </Press>
    </group>
  );
}
