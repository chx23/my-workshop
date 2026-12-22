import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { Pieces, useGeometry, type Piece } from '../kit.tsx';
import { paperMap, ribbon } from '../paper.ts';
import { DOOR, SHAFT, STATIONS, WALL_Z } from './layout.ts';

const X0 = -17;
const COLS = 67;
const ROWS = 14;
const W = 0.98;
const H = 0.56;
const Y0 = 0.62;

export interface Box {
  readonly x: number;
  readonly y: number;
}

/** Every deposit box of the wall; the round doors take the place of some. */
export const BOXES: readonly Box[] = (() => {
  const out: Box[] = [];
  for (let c = 0; c < COLS; c += 1)
    for (let r = 0; r < ROWS; r += 1) {
      const x = X0 + (c + 0.5) * W, y = Y0 + (r + 0.5) * H;
      const far = STATIONS.every((s) => {
        const dx = Math.max(0, Math.abs(x - (s + DOOR.x)) - W / 2 + 0.06), dy = Math.max(0, Math.abs(y - DOOR.y) - H / 2 + 0.06);
        return Math.hypot(dx, dy) > DOOR.r;
      });
      if (far) out.push({ x, y });
    }
  return out;
})();

/** The boxes as they light up, spreading from a point on the wall. */
export function boxesFrom(x: number, y: number): readonly Box[] {
  return [...BOXES].sort((a, b) => Math.hypot(a.x - x, (a.y - y) * 1.5) - Math.hypot(b.x - x, (b.y - y) * 1.5));
}

const windowGeometry = new THREE.PlaneGeometry(W * 0.74, H * 0.62);
const windowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const knob = new THREE.SphereGeometry(0.035, 10, 8);

/** Lamps behind the box fronts: one for every possibility that has been counted. */
export function Lights({ order, count, color = '#ffb650' }: { order: readonly Box[]; count: number; color?: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const shown = useRef(0);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    const r = rng(33);
    const c = new THREE.Color();
    order.forEach((b, i) => {
      mesh.setMatrixAt(i, m.makeTranslation(b.x, b.y, WALL_Z + 0.215));
      mesh.setColorAt(i, c.set(color).multiplyScalar(0.62 + r() * 0.5));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [order, color]);
  useFrame((_, raw) => {
    const goal = Math.min(count, order.length);
    const dt = Math.min(raw, 0.05);
    const d = goal - shown.current;
    // each new crowd takes about as long as the last, however many it is
    shown.current = stageBridge.motionReduced() || Math.abs(d) < 0.5 ? goal : shown.current + d * (1 - Math.exp(-dt * 3.4)) + Math.sign(d) * dt * 6;
    const n = Math.round(THREE.MathUtils.clamp(shown.current, 0, order.length));
    if (ref.current!.count !== n) ref.current!.count = n;
    ref.current!.visible = n > 0;
  });
  return <instancedMesh ref={ref} args={[windowGeometry, windowMaterial, order.length]} frustumCulled={false} />;
}

function Boxes() {
  const pieces = useMemo<Piece[]>(() => {
    const r = rng(9);
    return BOXES.map((b) => {
      const v = 0.7 + r() * 0.3;
      return { at: [b.x, b.y, WALL_Z] as const, tint: new THREE.Color(v * 0.96, v, v * 1.05) };
    });
  }, []);
  const knobs = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    BOXES.forEach((b, i) => knobs.current!.setMatrixAt(i, m.makeTranslation(b.x + W * 0.41, b.y, WALL_Z + 0.22)));
    knobs.current!.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group>
      <Pieces pieces={pieces} size={[W - 0.045, H - 0.045, 0.4]} mat="steel" tint="#aeb5be" bevel={0.035} cast={false} />
      <instancedMesh ref={knobs} args={[knob, material('brass'), BOXES.length]} frustumCulled={false} />
    </group>
  );
}

const ring = new THREE.TorusGeometry(DOOR.r + 0.16, 0.26, 22, 96);
const inner = new THREE.CylinderGeometry(DOOR.r + 0.02, DOOR.r + 0.02, 1.7, 96, 1, true).rotateX(Math.PI / 2);
const bolt = new THREE.CylinderGeometry(0.1, 0.1, 0.12, 6).rotateX(Math.PI / 2);
const cuff = new THREE.RingGeometry(DOOR.r, DOOR.r + 0.62, 96);

function Opening({ x }: { x: number }) {
  const bolts = useMemo<Piece[]>(() => Array.from({ length: 24 }, (_, i) => ({ at: [Math.cos((i * Math.PI) / 12) * (DOOR.r + 0.18), Math.sin((i * Math.PI) / 12) * (DOOR.r + 0.18), 0.3] as const })), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    bolts.forEach((b, i) => ref.current!.setMatrixAt(i, m.makeTranslation(...b.at)));
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [bolts]);
  return (
    <group position={[x, DOOR.y, WALL_Z + 0.12]}>
      <mesh geometry={cuff} material={material('blackSteel')} position={[0, 0, 0.1]} />
      <mesh geometry={ring} material={material('steel', '#aab4c2')} castShadow receiveShadow scale={[1, 1, 0.7]} />
      <mesh geometry={inner} position={[0, 0, -0.75]}>
        <meshStandardMaterial color="#5a6472" metalness={0.8} roughness={0.42} side={THREE.BackSide} />
      </mesh>
      <instancedMesh ref={ref} args={[bolt, material('brass'), 24]} />
    </group>
  );
}

const leaf = new THREE.CylinderGeometry(DOOR.r - 0.04, DOOR.r - 0.22, 0.72, 96).rotateX(Math.PI / 2);
const plate = new THREE.CylinderGeometry(DOOR.r * 0.86, DOOR.r * 0.88, 0.1, 96).rotateX(Math.PI / 2);
const wheel = new THREE.TorusGeometry(0.95, 0.075, 14, 56);
const rod = new THREE.CylinderGeometry(0.075, 0.075, 0.9, 16);

function DoorWheel({ hand }: { hand: RefObject<THREE.Group | null> }) {
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => (
        <group key={i} rotation={[0, 0, (i * Math.PI) / 6]}>
          <mesh geometry={rod} material={material('brass')} position={[0, DOOR.r - 0.62, 0.46]} castShadow />
        </group>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.55]} material={material('blackSteel')} castShadow>
        <cylinderGeometry args={[0.5, 0.62, 0.36, 40]} />
      </mesh>
      <group ref={hand} position={[0, 0, 0.86]}>
        <mesh geometry={wheel} material={material('brass')} castShadow />
        {[0, 1, 2].map((i) => (
          <Block key={i} mat="brass" size={[0.09, 1.86, 0.08]} rotation={[0, 0, (i * Math.PI) / 3]} />
        ))}
      </group>
    </>
  );
}

/** A steel door as thick as a hand is long. It is drawn back out of its seat and swings away behind the wall; its wheel spins first. `face` takes the place of the wheel. */
export function RoundDoor({ x, open, face }: { x: number; open: boolean; face?: ReactNode }) {
  const hinge = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Group>(null);
  const k = useRef(open ? 1 : 0);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const goal = open ? 1 : 0;
    k.current = stageBridge.motionReduced() ? goal : THREE.MathUtils.clamp(k.current + Math.sign(goal - k.current) * dt * 0.62, 0, 1);
    if (Math.abs(goal - k.current) < dt) k.current = goal;
    // out of its seat first, then aside, behind the wall
    hinge.current!.position.z = WALL_Z + 0.62 - 2.3 * THREE.MathUtils.smootherstep(k.current, 0.2, 0.55);
    hinge.current!.rotation.y = 1.95 * THREE.MathUtils.smootherstep(k.current, 0.5, 1);
    if (hand.current) hand.current.rotation.z = -THREE.MathUtils.smoothstep(k.current, 0, 0.3) * 4.2;
  });
  return (
    <>
    <group ref={hinge} position={[x - DOOR.r - 0.1, DOOR.y, WALL_Z + 0.62]}>
      <group position={[DOOR.r + 0.1, 0, -0.3]}>
        <mesh geometry={leaf} material={material('steel', '#98a3b3')} castShadow receiveShadow />
        <mesh geometry={plate} material={material('steel', '#c0c9d4')} position={[0, 0, 0.38]} receiveShadow />
        {face ? <group position={[0, 0, 0.43]}>{face}</group> : <DoorWheel hand={hand} />}
      </group>
    </group>
    <Block mat="iron" size={[0.44, 2.2, 0.5]} position={[x - DOOR.r - 0.2, DOOR.y, WALL_Z + 0.52]} bevel={0.08} />
    </>
  );
}

const paper = new THREE.MeshStandardMaterial({ color: '#b3a88f', roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.4 });
const beam = new THREE.MeshBasicMaterial({ color: '#ffb868', transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });

/** The way back up: a ladder in a shaft of warm light, and the tape of the attic hanging down through the hatch. */
function Shaft() {
  if (!paper.map) paper.map = paperMap();
  const tape = useGeometry(
    () =>
      ribbon(
        [
          { at: [1.5, 9.6, 0.3], across: [1, 0, 0.2], width: 1.0 },
          { at: [1.45, 6.4, 0.5], across: [1, 0, 0.15], width: 1.0 },
          { at: [1.6, 3.2, 0.75], across: [1, 0, -0.1], width: 1.0 },
          { at: [1.6, 0.9, 1.0], across: [1, 0, 0], width: 1.0 },
          { at: [1.6, 0.34, 1.7], across: [1, 0, 0.1], width: 1.0 },
          { at: [1.9, 0.9, 2.3], across: [1, 0, 0.3], width: 1.0 },
          { at: [2.3, 0.42, 3.0], across: [0.9, 0, 0.5], width: 1.0 },
          { at: [2.9, 0.05, 3.7], across: [0.8, 0, 0.7], width: 1.0 },
          { at: [3.6, 0.05, 4.3], across: [0.75, 0, 0.75], width: 1.0 },
        ],
        0,
        1,
        140
      ),
    []
  );
  return (
    <group position={[SHAFT.x, 0, SHAFT.z]}>
      {[-0.62, 0.62].map((x) => (
        <Block key={x} mat="iron" size={[0.12, 10, 0.16]} position={[x, 5, -1.2]} rotation={[-0.06, 0, 0]} bevel={0.03} />
      ))}
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={i} material={material('steel')} position={[0, 0.6 + i * 0.7, -0.92 - i * 0.042]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 1.3, 12]} />
        </mesh>
      ))}
      <mesh geometry={tape} material={paper} castShadow receiveShadow />
      {[0.5, -0.4].map((ry) => (
        <mesh key={ry} material={beam} position={[0.8, 4.6, -0.2]} rotation={[0, ry, 0]}>
          <planeGeometry args={[3.4, 9.4]} />
        </mesh>
      ))}
    </group>
  );
}

const LENGTH = COLS * W;
const MID = X0 + LENGTH / 2;

export function Vault() {
  const tiles = useMemo<Piece[]>(() => {
    const r = rng(4);
    return Array.from({ length: 17 * 4 }, (_, i) => {
      const v = 0.72 + r() * 0.28;
      return { at: [X0 + (Math.floor(i / 4) + 0.5) * 3.9, -0.2, -5 + ((i % 4) + 0.5) * 3.9] as const, tint: new THREE.Color(v, v, v) };
    });
  }, []);
  const ribs = useMemo<Piece[]>(() => [-15.2, -5.9, 10.4, 21.9, 38.2, 46].map((x) => ({ at: [x, 4.6, WALL_Z + 0.5] as const })), []);
  return (
    <group>
      <Pieces pieces={tiles} size={[3.87, 0.4, 3.87]} mat="granite" tint="#e2e8f0" bevel={0.04} cast={false} />
      <Block mat="brass" size={[LENGTH, 0.03, 0.1]} position={[MID, 0.012, 4.76]} cast={false} />
      <Block mat="iron" size={[LENGTH, 0.62, 0.7]} position={[MID, 0.3, WALL_Z + 0.06]} bevel={0.06} />
      <Boxes />
      <Block mat="iron" size={[LENGTH, 0.5, 0.9]} position={[MID, Y0 + ROWS * H + 0.26, WALL_Z + 0.1]} bevel={0.08} />
      <Pieces pieces={ribs} size={[0.7, 9.4, 0.8]} mat="iron" tint="#5d6876" bevel={0.1} />
      <Block mat="iron" tint="#2c333d" size={[LENGTH, 0.5, 16]} position={[MID, 9.6, 1.5]} cast={false} />
      {STATIONS.map((s) => (
        <Opening key={s} x={s + DOOR.x} />
      ))}
      <Shaft />
    </group>
  );
}
