import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { Pieces, Plate, type Piece } from '../kit.tsx';
import { BAY, BENCH, EAVES, SKY_S, SKY_X, STATIONS, onSlope } from './layout.ts';

const LENGTH = BENCH.x1 - BENCH.x0;
const MID = (BENCH.x0 + BENCH.x1) / 2;
const ROW = 0.82;
const X0 = SKY_X - BAY * 5;
const BAYS = 22;
const TILT: V3 = [Math.PI / 2 - EAVES.pitch, 0, 0];

const inSky = (x: number) => STATIONS.some((s) => Math.abs(x - (s + SKY_X + BAY / 2)) < 0.1);

/** Boards, rafters and the frames of the skylights. */
function Roof() {
  const { boards, rafters, frames } = useMemo(() => {
    const r = rng(41);
    const b: Piece[] = [];
    const f: Piece[] = [];
    const beams: Piece[] = [];
    for (let i = 0; i < BAYS; i += 1) {
      const x = X0 + (i + 0.5) * BAY;
      for (let s = ROW / 2; s < 13; s += ROW) {
        if (inSky(x) && s > SKY_S[0] && s < SKY_S[1]) continue;
        const v = 0.62 + r() * 0.38;
        b.push({ at: onSlope(x, s, -0.06), turn: TILT, tint: new THREE.Color(v, v * 0.98, v * 0.95) });
      }
      beams.push({ at: onSlope(x - BAY / 2, 6.2, 0.2), turn: TILT });
      if (inSky(x)) {
        const mid = (SKY_S[0] + SKY_S[1]) / 2;
        const tall = SKY_S[1] - SKY_S[0];
        for (const e of SKY_S) f.push({ at: onSlope(x, e, 0.02), turn: TILT, size: [BAY, 0.2, 0.3] });
        for (const e of [-1, 1]) f.push({ at: onSlope(x + e * (BAY / 2 - 0.22), mid, 0.02), turn: TILT, size: [0.16, tall, 0.3] });
        f.push({ at: onSlope(x, mid, 0), turn: TILT, size: [0.09, tall, 0.12] });
        f.push({ at: onSlope(x, mid + 0.2, 0), turn: TILT, size: [BAY, 0.09, 0.12] });
      }
    }
    return { boards: b, rafters: beams, frames: f };
  }, []);
  return (
    <group>
      <Pieces pieces={boards} size={[BAY - 0.02, ROW - 0.03, 0.12]} mat="walnut" tint="#a58a72" bevel={0.03} />
      <Pieces pieces={rafters} size={[0.34, 13.4, 0.46]} mat="walnut" tint="#8d705a" bevel={0.05} />
      <Pieces pieces={frames} size={[1, 1, 1]} mat="blackSteel" tint="#1d2430" bevel={0.04} />
    </group>
  );
}

let skyMap: THREE.CanvasTexture | null = null;
/** Night outside: a bright moon, thin cloud and stars. */
function skyTexture() {
  if (skyMap) return skyMap;
  const el = document.createElement('canvas');
  el.width = el.height = 1024;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, '#0b1430');
  g.addColorStop(1, '#253c68');
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 1024);
  const r = rng(12);
  for (let i = 0; i < 620; i += 1) {
    const v = r();
    c.fillStyle = `rgba(${215 + r() * 40},${225 + r() * 30},255,${0.2 + v * 0.75})`;
    c.beginPath();
    c.arc(r() * 1024, r() * 1024, v > 0.95 ? 2.2 : 0.5 + r() * 0.9, 0, 7);
    c.fill();
  }
  const mx = 512, my = 512, R = 28;
  const halo = c.createRadialGradient(mx, my, R * 0.8, mx, my, R * 7);
  halo.addColorStop(0, 'rgba(206,222,255,0.5)');
  halo.addColorStop(0.25, 'rgba(150,180,240,0.16)');
  halo.addColorStop(1, 'rgba(120,150,220,0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, 1024, 1024);
  c.fillStyle = '#f2f3ea';
  c.beginPath();
  c.arc(mx, my, R, 0, 7);
  c.fill();
  c.save();
  c.clip();
  for (const [x, y, s, a] of [[-9, -7, 10, 0.2], [6, -13, 7, 0.16], [8, 5, 11, 0.18], [-11, 10, 8, 0.14], [1, 17, 6, 0.12], [15, -3, 5, 0.14]] as const) {
    c.fillStyle = `rgba(108,124,158,${a})`;
    c.beginPath();
    c.arc(mx + x, my + y, s, 0, 7);
    c.fill();
  }
  c.restore();
  for (let i = 0; i < 26; i += 1) {
    const x = r() * 1024, y = 560 + r() * 460, w = 120 + r() * 240;
    const cloud = c.createRadialGradient(x, y, 0, x, y, w);
    cloud.addColorStop(0, 'rgba(150,172,215,0.085)');
    cloud.addColorStop(1, 'rgba(150,172,215,0)');
    c.fillStyle = cloud;
    c.save();
    c.translate(0, y * 0.72);
    c.scale(1, 0.28);
    c.fillRect(x - w, y - w, w * 2, w * 2);
    c.restore();
  }
  skyMap = new THREE.CanvasTexture(el);
  skyMap.colorSpace = THREE.SRGBColorSpace;
  return skyMap;
}

let beamMap: THREE.CanvasTexture | null = null;
function beamTexture() {
  if (beamMap) return beamMap;
  const el = document.createElement('canvas');
  el.width = 128;
  el.height = 256;
  const c = el.getContext('2d')!;
  const across = c.createLinearGradient(0, 0, 128, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = across;
  c.fillRect(0, 0, 128, 256);
  c.globalCompositeOperation = 'destination-in';
  const down = c.createLinearGradient(0, 0, 0, 256);
  down.addColorStop(0, 'rgba(0,0,0,0)');
  down.addColorStop(0.3, 'rgba(0,0,0,0.8)');
  down.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = down;
  c.fillRect(0, 0, 128, 256);
  beamMap = new THREE.CanvasTexture(el);
  return beamMap;
}

/** Direction of the moon from a working camera, as slopes: it stands in the upper half of the skylight. */
export const MOON = [0.2, -0.106] as const;

/** The moon is so far away that it walks along with the viewer from skylight to skylight. */
function Night() {
  const ref = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  useFrame(() => {
    ref.current!.position.x = camera.position.x + MOON[0] * (camera.position.z + 62);
    ref.current!.position.y = camera.position.y + MOON[1] * (camera.position.z + 62);
  });
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ map: beamTexture(), color: '#7f9fe0', transparent: true, opacity: 0.17, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), []);
  return (
    <group>
      <mesh ref={ref} position={[15, 20, -62]}>
        <planeGeometry args={[110, 110]} />
        <meshBasicMaterial map={skyTexture()} fog={false} toneMapped={false} />
      </mesh>
      {STATIONS.map((s) => (
        <group key={s}>
          {[-0.95, 0.95].map((dx) => (
            <mesh key={dx} material={beam} position={[s + SKY_X + BAY / 2 + dx - 0.5, 3.6, -2.5]} rotation={[0.62, 0.0, 0.1]}>
              <planeGeometry args={[2.5, 8.6]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

const dialGeometry = new THREE.CylinderGeometry(1, 1, 0.12, 48).rotateX(Math.PI / 2);
const rimGeometry = new THREE.TorusGeometry(1.03, 0.09, 12, 56);
const tickGeometry = new THREE.BoxGeometry(0.05, 0.16, 0.01);
const handGeometry = new THREE.BoxGeometry(0.07, 0.86, 0.02).translate(0, 0.36, 0);
const shortHand = new THREE.BoxGeometry(0.09, 0.58, 0.02).translate(0, 0.22, 0);
const bobGeometry = new THREE.CylinderGeometry(0.24, 0.24, 0.06, 28).rotateX(Math.PI / 2);

/** What drives every clock on the wall: they move one notch for each step a machine takes, and stop with it. */
export interface Beat {
  readonly steps: number;
  /** A machine that never halts: the clocks run on by themselves. */
  readonly endless: boolean;
}

function Clock({ at, r, phase, beat, pendulum = true }: { at: V3; r: number; phase: number; beat: Beat; pendulum?: boolean }) {
  const minute = useRef<THREE.Mesh>(null);
  const hour = useRef<THREE.Mesh>(null);
  const rod = useRef<THREE.Group>(null);
  const run = useRef(0);
  const swing = useRef({ amp: 0, t: phase });
  const seen = useRef(beat.steps);
  const a = useSpring(beat.steps * (Math.PI / 30), 520, 15);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const still = stageBridge.motionReduced();
    if (beat.endless && !still) run.current += dt * 1.6;
    if (seen.current !== beat.steps || beat.endless) {
      seen.current = beat.steps;
      swing.current.amp = still ? 0 : 1;
    } else swing.current.amp *= Math.exp(-dt * 0.55);
    const total = phase + a.current + run.current;
    minute.current!.rotation.z = -total;
    hour.current!.rotation.z = -total / 12 - phase * 2;
    if (rod.current) {
      swing.current.t += dt * (4.4 / Math.sqrt(r));
      rod.current.rotation.z = Math.sin(swing.current.t) * 0.2 * swing.current.amp;
    }
  });
  return (
    <group position={[...at]}>
      <group scale={r}>
        <mesh geometry={dialGeometry} material={material('ceramic', '#e9dfca')} castShadow receiveShadow />
        <mesh geometry={rimGeometry} material={material('brass')} castShadow />
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} geometry={tickGeometry} material={material('blackSteel')} position={[Math.sin((i * Math.PI) / 6) * 0.82, Math.cos((i * Math.PI) / 6) * 0.82, 0.068]} rotation={[0, 0, -(i * Math.PI) / 6]} />
        ))}
        <mesh ref={hour} geometry={shortHand} material={material('blackSteel')} position={[0, 0, 0.075]} />
        <mesh ref={minute} geometry={handGeometry} material={material('blackSteel')} position={[0, 0, 0.095]} />
      </group>
      {pendulum ? (
        <group>
          <Block mat="walnut" tint="#a88870" size={[r * 1.3, r * 2.5, 0.16]} position={[0, -r * 1.75, -0.04]} bevel={0.04} />
          <group ref={rod} position={[0, -r * 0.7, 0.08]}>
            <Block mat="brass" size={[0.035, r * 1.5, 0.02]} position={[0, -r * 0.75, 0]} cast={false} />
            <mesh geometry={bobGeometry} material={material('brass', '#e0b566')} position={[0, -r * 1.55, 0.02]} scale={r * 1.2} castShadow />
          </group>
        </group>
      ) : null}
    </group>
  );
}

/** Clocks hang on the back wall between the machines. */
const CLOCKS: readonly { at: V3; r: number; phase: number; pendulum?: boolean }[] = STATIONS.flatMap((s, i) => [
  // the wheel of the third machine stands where this one would hang
  ...(i < 2 ? [{ at: [s + 3.7, 2.15, -7.05] as const, r: 0.62, phase: 0.7 + i }] : []),
  { at: [s + 8.9, 2.0, -7.05] as const, r: 0.72, phase: 4.2 + i },
  { at: [s + 10.6, 2.4, -7.05] as const, r: 0.5, phase: 5.3 + i },
  { at: [s - 8.6, 2.2, -7.05] as const, r: 0.56, phase: 3.0 + i },
]);

/** Which clocks can be seen from here; the rest are not drawn. */
export function Attic({ beat, signs }: { beat: Beat; signs: readonly { readonly x: number; readonly text: string }[] }) {
  const planks = useMemo<Piece[]>(() => {
    const r = rng(8);
    const n = Math.ceil(LENGTH / 7.1);
    return Array.from({ length: n * 3 }, (_, i) => {
      const v = 0.8 + r() * 0.2;
      return { at: [BENCH.x0 + (Math.floor(i / 3) + 0.5) * 7.1, -0.25, BENCH.z0 + ((i % 3) + 0.5) * 4] as const, tint: new THREE.Color(v, v, v) };
    });
  }, []);
  const wall = useMemo<Piece[]>(() => {
    const r = rng(19);
    return Array.from({ length: Math.ceil((LENGTH + 30) / 1.1) }, (_, i) => {
      const v = 0.66 + r() * 0.34;
      return { at: [BENCH.x0 - 15 + (i + 0.5) * 1.1, 1.1, EAVES.z] as const, tint: new THREE.Color(v, v, v) };
    });
  }, []);
  return (
    <group>
      <Pieces pieces={planks} size={[7.08, 0.5, 3.985]} mat="beech" tint="#a48a70" bevel={0.03} cast={false} />
      <Block mat="walnut" size={[LENGTH, 0.8, 0.3]} position={[MID, -0.36, BENCH.z1 + 0.15]} />
      <Block mat="brass" size={[LENGTH, 0.05, 0.36]} position={[MID, 0.05, BENCH.z1 + 0.15]} cast={false} />
      <Pieces pieces={wall} size={[1.07, 5, 0.2]} mat="walnut" tint="#8a7362" bevel={0.03} cast={false} />
      <Block mat="walnut" tint="#6b5140" size={[LENGTH + 30, 0.36, 0.7]} position={[MID, EAVES.y + 0.1, EAVES.z + 0.1]} />
      <Roof />
      <Night />
      {CLOCKS.map((c) => (
        <Clock key={c.at[0]} {...c} beat={beat} />
      ))}
      {signs.map((s) => (
        <Plate key={s.x} text={s.text} position={[s.x, EAVES.y + 0.12, EAVES.z + 0.5]} width={0.3 * s.text.length + 0.7} height={0.46} size={0.44} mat="enamel" tint="#14201f" color="#f0dfb8" />
      ))}
    </group>
  );
}
