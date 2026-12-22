import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { Boards } from '../parts.tsx';
import { DIAL_AT, ROOM } from './layout.ts';
import { Shaft, Wheel, radiusOf, useTrain } from './gears.tsx';

/** Old lime-washed brick: drawn once, shared by both walls of the loft. */
function brick(): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = el.height = 1024;
  const c = el.getContext('2d')!;
  const r = rng(41);
  c.fillStyle = '#4c4a48';
  c.fillRect(0, 0, 1024, 1024);
  const [w, h] = [128, 51.2];
  for (let row = 0; row < 20; row += 1) {
    for (let i = -1; i < 8; i += 1) {
      const x = i * w + (row % 2 ? w / 2 : 0);
      const v = 0.72 + r() * 0.4;
      const warm = r() < 0.16;
      c.fillStyle = `rgb(${(warm ? 132 : 112) * v},${(warm ? 104 : 106) * v},${(warm ? 88 : 104) * v})`;
      const at = ((x % 1024) + 1024) % 1024;
      for (const px of [at, at - 1024]) c.fillRect(px + 3, row * h + 3, w - 6, h - 6);
    }
  }
  for (let i = 0; i < 9000; i += 1) {
    c.fillStyle = r() < 0.5 ? 'rgba(255,248,235,0.05)' : 'rgba(0,0,0,0.09)';
    c.fillRect(r() * 1024, r() * 1024, 2 + r() * 9, 2 + r() * 5);
  }
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 2);
  t.anisotropy = 8;
  return t;
}
let wall: THREE.Material | undefined;
const wallMaterial = () => (wall ??= new THREE.MeshStandardMaterial({ map: brick(), roughness: 0.94, metalness: 0, envMapIntensity: 0.5 }));

const BEAM = '#8b6f55';
const POSTS = [-8.2, 7.7, 23.6] as const;

/** A lit gradient fading into the room: daylight that falls through the glass of the dial. */
function rays(): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = 256;
  el.height = 256;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,232,190,0.55)');
  g.addColorStop(0.5, 'rgba(255,224,176,0.16)');
  g.addColorStop(1, 'rgba(255,220,170,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  c.globalCompositeOperation = 'destination-in';
  const s = c.createLinearGradient(0, 0, 256, 0);
  s.addColorStop(0, 'rgba(0,0,0,0)');
  s.addColorStop(0.5, 'rgba(0,0,0,1)');
  s.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = s;
  c.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(el);
}
let beamLight: THREE.Material | undefined;
const rayMaterial = () => (beamLight ??= new THREE.MeshBasicMaterial({ map: rays(), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));

/** The pendulum swings once every two ticks. */
function Pendulum() {
  const ref = useRef<THREE.Group>(null);
  const train = useTrain();
  useFrame(() => {
    ref.current!.rotation.z = 0.13 * Math.sin((train.current % 2) * Math.PI);
  });
  return (
    <group position={[8.6, 8.7, -2.6]} ref={ref}>
      <mesh material={material('steel')} position={[0, -2.9, 0]} castShadow>
        <boxGeometry args={[0.07, 5.8, 0.04]} />
      </mesh>
      <mesh material={material('brass')} position={[0, -5.9, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.72, 0.72, 0.14, 56]} />
      </mesh>
      <mesh material={material('brass', '#8f6f38')} position={[0, -5.9, 0.075]}>
        <torusGeometry args={[0.56, 0.03, 10, 56]} />
      </mesh>
    </group>
  );
}

/** Weights on ropes drive an old clock. They hang behind the race shafts. */
function Weights() {
  return (
    <group>
      {[[24.7, 4.6], [25.7, 2.9]].map(([x, y], i) => (
        <group key={x} position={[x, 0, -2.7]}>
          <Shaft from={[0, y + 0.8, 0]} to={[0, 10.4, 0]} radius={0.028} mat="iron" />
          <mesh material={material('iron')} position={[0, y, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.36, 0.36, 1.5, 32]} />
          </mesh>
          <mesh material={material('brass')} position={[0, y + 0.62 - i * 0.02, 0]}>
            <cylinderGeometry args={[0.375, 0.375, 0.09, 32]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** The going train over the dial and the long shaft that carries its motion to the race. */
function Train() {
  const r = [48, 24, 64, 16].map(radiusOf);
  const [x, y] = [3.6, 8.1];
  return (
    <group>
      <Wheel teeth={48} ratio={-1} position={[x, y, -3.3]} />
      <Wheel teeth={24} ratio={1} phase={0.5} position={[x + (r[0] + r[1]) * Math.cos(-0.45), y + (r[0] + r[1]) * Math.sin(-0.45), -3.3]} mat="steel" spokes={5} />
      <Wheel teeth={64} ratio={0.6} position={[x - 0.2, y, -3.5]} mat="iron" tint="#4a4238" depth={0.12} spokes={8} />
      <Wheel teeth={48} ratio={1} position={[-6.0, 7.5, -3.3]} mat="brass" tint="#a98748" />
      <Wheel teeth={24} ratio={-1} phase={0.4} position={[-6.0 + (r[0] + r[1]) * Math.cos(-1.1), 7.5 + (r[0] + r[1]) * Math.sin(-1.1), -3.3]} mat="steel" spokes={5} />
      <Wheel teeth={48} ratio={1} position={[13.2, 8.3, -2.8]} />
      <Wheel teeth={24} ratio={-1} phase={0.5} position={[13.2 + r[0] + r[1], 8.3, -2.8]} mat="steel" spokes={5} />
      <Wheel teeth={64} ratio={0.5} position={[19.6, 7.9, -3]} mat="iron" tint="#4a4238" depth={0.12} spokes={8} />
      <Wheel teeth={48} ratio={-0.5} phase={0.5} position={[19.6 - (r[2] + r[0]) * Math.cos(0.5), 7.9 + (r[2] + r[0]) * Math.sin(0.5), -3]} mat="brass" tint="#a98748" />
    </group>
  );
}

export function Loft() {
  const w = ROOM.x1 - ROOM.x0;
  const mid = (ROOM.x0 + ROOM.x1) / 2;
  return (
    <group>
      <Boards x0={ROOM.x0} x1={ROOM.x1} z0={ROOM.z0} z1={ROOM.z1} tint="#a58d74" />
      <mesh material={wallMaterial()} position={[mid, 6, ROOM.z0]} receiveShadow>
        <planeGeometry args={[w, 13]} />
      </mesh>
      {POSTS.map((x) => (
        <group key={x}>
          <Block mat="walnut" tint={BEAM} size={[0.62, 12, 0.62]} position={[x, 6, ROOM.z0 + 0.3]} bevel={0.05} />
          {[-1, 1].map((s) => (
            <Block key={s} mat="walnut" tint={BEAM} size={[0.4, 3.4, 0.4]} position={[x + s * 1.15, 9.4, ROOM.z0 + 0.34]} rotation={[0, 0, -s * 0.76]} bevel={0.04} />
          ))}
          <Block mat="iron" size={[0.8, 0.3, 0.74]} position={[x, 0.15, ROOM.z0 + 0.32]} />
        </group>
      ))}
      <Block mat="walnut" tint={BEAM} size={[w, 0.6, 0.66]} position={[mid, 10.4, ROOM.z0 + 0.3]} />
      <Block mat="walnut" tint="#6f5844" size={[w, 0.5, 0.16]} position={[mid, 0.25, ROOM.z0 + 0.08]} />
      <Train />
      <Pendulum />
      <Weights />
      {/* light through the dial, leaning into the room */}
      {[-1.2, 0.2, 1.4].map((o, i) => (
        <mesh key={o} material={rayMaterial()} position={[DIAL_AT[0] + o * 0.9 - 0.3, 3.1, 0.6]} rotation={[-0.78, 0, 0.1 * (i - 1)]}>
          <planeGeometry args={[2.1, 8.4]} />
        </mesh>
      ))}
    </group>
  );
}
