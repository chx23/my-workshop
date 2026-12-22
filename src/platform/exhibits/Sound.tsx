import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Painting } from '../three/kit/Painting.tsx';
import { Forged, washer, type Forge } from './forge.tsx';
import { smooth, type ExhibitProps } from './wake.ts';

const REEL = 1.36;
const REELS = [-1.5, 1.5] as const;
const REEL_Y = 3.36;
/** Tape left on each reel: the full one turns slower. */
const PACK = [1.12, 0.74] as const;
const FACE = 0.94;

function forgeDeck(f: Forge) {
  f.block('walnut', [6.5, 5.1, 1.8], [0, 2.55, 0], { r: 0.12 });
  f.block('aluminium', [6.1, 4.72, 0.1], [0, 2.55, 0.88], { r: 0.05 });
  f.block('blackSteel', [6.0, 1.22, 0.08], [0, 0.84, 0.92], { r: 0.03 });
  f.block('brass', [6.0, 0.035, 0.1], [0, 1.49, 0.92]);
  for (const x of [-2.86, 2.86]) for (const y of [0.3, 1.72, 4.76]) {
    f.rod('steel', 0.075, 0.05, [x, y, FACE], { rot: [Math.PI / 2, 0, 0] });
    f.block('blackSteel', [0.11, 0.018, 0.02], [x, y, FACE + 0.025], { rot: [0, 0, 0.6] });
  }
  for (const x of [-2.6, 2.6]) for (const z of [-0.5, 0.5]) f.rod('rubber', 0.2, 0.1, [x, -0.03, z]);
  // carrying handles
  for (const s of [-1, 1]) f.tube('brass', [[s * 3.26, 2.9, -0.45], [s * 3.52, 2.9, -0.4], [s * 3.52, 2.9, 0.4], [s * 3.26, 2.9, 0.45]], 0.06, { tension: 0.2 });
  // head cover, three heads, capstan and pinch roller
  f.block('blackSteel', [2.3, 0.62, 0.12], [-0.1, 1.86, FACE], { r: 0.05 });
  for (const [i, x] of [-0.8, -0.2, 0.4].entries()) {
    f.block('steel', [0.4, 0.38, 0.34], [x, 1.84, FACE + 0.2], { r: 0.06 });
    f.rod('brass', 0.15, 0.3, [x, 2.0, FACE + 0.2], { rot: [Math.PI / 2, 0, 0] });
    f.block('enamel', [0.3, 0.05, 0.02], [x, 1.76, FACE + 0.375], { tint: ['#b8452f', '#d9a441', '#3f8f86'][i], r: 0.005 });
  }
  f.rod('steel', 0.05, 0.62, [1.02, 2.06, FACE + 0.3], { rot: [Math.PI / 2, 0, 0] });
  f.rod('rubber', 0.19, 0.26, [1.02, 1.8, FACE + 0.22], { rot: [Math.PI / 2, 0, 0] });
  f.rod('steel', 0.08, 0.32, [1.02, 1.8, FACE + 0.24], { rot: [Math.PI / 2, 0, 0] });
  for (const x of [-2.6, 2.6]) {
    f.rod('steel', 0.17, 0.3, [x, 2.12, FACE + 0.2], { rot: [Math.PI / 2, 0, 0] });
    f.ring('brass', 0.19, 0.025, [x, 2.12, FACE + 0.36], { rot: [Math.PI / 2, 0, 0] });
  }
  // the tape: thin, brown, glossy, always under tension
  const path: [number, number][] = [
    [REELS[0] - PACK[0], REEL_Y - 0.1], [-2.76, 2.06], [-2.52, 1.96], [-1.0, 2.13], [0.6, 2.13], [1.02, 2.01], [1.4, 2.02], [2.54, 1.96], [2.76, 2.1], [REELS[1] + PACK[1], REEL_Y - 0.12],
  ];
  for (let i = 1; i < path.length; i += 1) {
    const [x0, y0] = path[i - 1], [x1, y1] = path[i];
    f.block('plastic', [Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.022, 0.2], [(x0 + x1) / 2, (y0 + y1) / 2, FACE + 0.24], { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)], tint: '#4a2a18', r: 0.004 });
  }
  // meters, knobs and keys
  for (const x of [-2.24, -0.98]) f.block('aluminium', [1.2, 0.86, 0.1], [x, 0.9, FACE + 0.03], { r: 0.04 });
  for (const [i, x] of [0.28, 1.1, 1.92].entries()) {
    f.rod('blackSteel', 0.34, 0.04, [x, 0.98, FACE + 0.05], { rot: [Math.PI / 2, 0, 0] });
    f.rod('aluminium', 0.24, 0.3, [x, 0.98, FACE + 0.18], { rot: [Math.PI / 2, 0, 0], r2: 0.27 });
    f.ring('brass', 0.23, 0.02, [x, 0.98, FACE + 0.33], { rot: [Math.PI / 2, 0, 0] });
    const a = [-0.7, 0.5, 1.5][i];
    f.block('blackSteel', [0.03, 0.18, 0.02], [x + 0.11 * Math.sin(a), 0.98 + 0.11 * Math.cos(a), FACE + 0.335], { rot: [0, 0, -a] });
  }
  for (let i = 0; i < 5; i += 1) f.block(i === 4 ? 'enamel' : 'ceramic', [0.42, 0.24, 0.26], [0.2 + i * 0.5, 0.44, FACE + 0.12], { r: 0.05, rot: [i === 1 ? 0.28 : 0, 0, 0], tint: i === 4 ? '#b8452f' : undefined });
  f.rod('brass', 0.12, 0.2, [2.66, 0.98, FACE + 0.1], { rot: [Math.PI / 2, 0, 0] });
}
function forgeReel(f: Forge, pack: number) {
  const s = washer(REEL, 0.13);
  for (let k = 0; k < 3; k += 1) {
    const a = (k / 3) * Math.PI * 2 + 0.2, w = 1.42;
    const h = new THREE.Path();
    h.absarc(0, 0, REEL - 0.17, a, a + w, false);
    h.absarc(0, 0, 0.5, a + w - 0.16, a + 0.16, true);
    h.closePath();
    s.holes.push(h);
  }
  f.cut('aluminium', s, 0.05, [0, 0, 0.3], { bevel: 0.012, curve: 60 });
  f.cut('aluminium', washer(REEL, 0.1), 0.03, [0, 0, 0.02], { bevel: 0.006, curve: 60 });
  f.rod('plastic', pack, 0.22, [0, 0, 0.17], { rot: [Math.PI / 2, 0, 0], tint: '#3b2015' });
  for (let r = 0.56; r < pack; r += 0.11) f.ring('plastic', r, 0.006, [0, 0, 0.282], { rot: [Math.PI / 2, 0, 0], tint: '#5c3522', sides: 72 });
  f.rod('blackSteel', 0.46, 0.3, [0, 0, 0.19], { rot: [Math.PI / 2, 0, 0] });
  f.rod('brass', 0.15, 0.56, [0, 0, 0.26], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 3; k += 1) f.block('steel', [0.11, 0.3, 0.12], [0.2 * Math.sin((k / 3) * 6.283), 0.2 * Math.cos((k / 3) * 6.283), 0.44], { rot: [0, 0, (-k / 3) * 6.283], r: 0.03 });
}
/** A ribbon microphone of the fifties: a ribbed pill in a yoke. */
function forgeMicrophone(f: Forge) {
  f.turned('blackSteel', [[0, 0.2], [0.18, 0.2], [0.32, 0.12], [0.72, 0.09], [0.78, 0.03], [0.78, 0]]);
  f.ring('brass', 0.74, 0.025, [0, 0.08, 0]);
  f.rod('steel', 0.06, 2.5, [0, 1.4, 0]);
  f.rod('brass', 0.1, 0.16, [0, 1.5, 0]);
  f.tube('steel', [[-0.62, 3.5, 0], [-0.62, 2.95, 0], [-0.34, 2.64, 0], [0.34, 2.64, 0], [0.62, 2.95, 0], [0.62, 3.5, 0]], 0.05, { tension: 0.3, steps: 60 });
  for (const s of [-1, 1]) f.rod('brass', 0.11, 0.12, [s * 0.62, 3.5, 0], { rot: [0, 0, Math.PI / 2] });
  const up: [number, number][] = [];
  for (let k = 0; k <= 12; k += 1) up.push([0.4 * Math.sin((k / 12) * Math.PI / 2), 0.62 + 0.34 * Math.cos((k / 12) * Math.PI / 2)]);
  f.turned('blackSteel', [...up, ...up.map(([r, y]) => [r, -y] as [number, number]).reverse()].map(([r, y]) => [r * 0.94, y] as const), [0, 3.5, 0]);
  for (let y = -0.86; y <= 0.861; y += 0.082) {
    const over = Math.max(0, Math.abs(y) - 0.62) / 0.34;
    f.ring('steel', 0.42 * Math.sqrt(Math.max(0.08, 1 - over * over)), 0.022, [0, 3.5 + y, 0], { sides: 40 });
  }
  f.block('steel', [0.88, 0.13, 0.88], [0, 3.5, 0], { r: 0.05 });
  f.block('brass', [0.3, 0.22, 0.03], [0, 3.5, 0.45], { r: 0.01 });
}
function forgeScope(f: Forge) {
  f.block('walnut', [5.3, 1.3, 0.34], [0, 0, -0.18], { r: 0.08 });
  f.block('blackSteel', [5.02, 1.02, 0.06], [0, 0, 0.0], { r: 0.02 });
  for (const s of [-1, 1]) {
    f.block('brass', [5.06, 0.05, 0.08], [0, s * 0.52, 0.03], { r: 0.015 });
    f.block('brass', [0.05, 1.08, 0.08], [s * 2.53, 0, 0.03], { r: 0.015 });
  }
}

const BARS = 76;
/** Eight levels, like the three-bit example in the course: awake, the smooth wave falls onto them. */
const LEVELS = 8;
/** A voice: three partials under a slowly breathing envelope. */
export function voice(t: number): number {
  const env = 0.5 + 0.5 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
  return (0.62 * Math.sin(t * 5.1) + 0.27 * Math.sin(t * 11.7 + 0.6) + 0.16 * Math.sin(t * 19.3 + 2)) * (0.32 + 0.68 * env);
}
export const quantise = (v: number, levels = LEVELS): number => {
  const i = Math.max(0, Math.min(levels - 1, Math.floor(((v + 1) / 2) * levels)));
  return ((i + 0.5) / levels) * 2 - 1;
};
const bars = new THREE.MeshBasicMaterial({ toneMapped: false });
const COOL = new THREE.Color('#5fd8e6').multiplyScalar(1.25), WARM = new THREE.Color('#ffc65a').multiplyScalar(1.7);

function Scope({ wake }: ExhibitProps) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const [m, c] = useMemo(() => [new THREE.Matrix4(), new THREE.Color()], []);
  const drawn = useRef(false);
  useFrame(() => {
    const w = wake.current;
    if (!w.live && drawn.current) return;
    drawn.current = true;
    const mesh = ref.current!;
    const gain = 0.5 + 0.5 * w.k;
    for (let i = 0; i < BARS; i += 1) {
      const raw = voice(w.t * 0.75 - (BARS - i) * 0.052);
      // samples are taken from the right: the freshest snap to their level first
      const snap = smooth(w.k * 1.7 - (1 - i / BARS) * 0.7);
      const v = THREE.MathUtils.lerp(raw * gain, quantise(raw), snap) * 0.44;
      m.makeScale(0.03 + 0.022 * snap, Math.max(0.03, Math.abs(v)), 0.02);
      m.setPosition((i - (BARS - 1) / 2) * 0.063, v / 2, 0.05);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.copy(COOL).lerp(WARM, snap));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <group position={[-0.5, 0.86, 2.12]} rotation={[-0.42, 0, 0]}>
      <Forged name="scope" make={forgeScope} />
      <instancedMesh ref={ref} args={[undefined, bars, BARS]} frustumCulled={false} raycast={() => undefined}>
        <boxGeometry />
      </instancedMesh>
    </group>
  );
}

function Meter({ x, wake, lag }: ExhibitProps & { x: number; lag: number }) {
  const needle = useRef<THREE.Group>(null);
  useFrame(() => {
    const w = wake.current;
    if (!w.live) return;
    const loud = Math.abs(voice(w.t * 0.75 - lag)) * (0.55 + 0.6 * w.k);
    needle.current!.rotation.z = THREE.MathUtils.lerp(needle.current!.rotation.z, 0.72 - loud * 1.5, 0.22);
  });
  return (
    <group position={[x, 0.9, FACE + 0.09]}>
      <Painting
        width={1.06}
        height={0.72}
        px={220}
        lit
        text="VU"
        deps={[]}
        draw={(c, w, h) => {
          const g = c.createRadialGradient(w / 2, h * 1.05, 10, w / 2, h, h * 1.1);
          g.addColorStop(0, '#f6dca4');
          g.addColorStop(1, '#c69a55');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
          c.lineWidth = 4;
          for (let i = 0; i <= 10; i += 1) {
            const a = -Math.PI / 2 - 0.78 + (i / 10) * 1.56;
            c.strokeStyle = i > 7 ? '#a8261a' : '#2b1c0c';
            c.beginPath();
            c.moveTo(w / 2 + Math.cos(a) * h * 0.72, h * 1.08 + Math.sin(a) * h * 0.72);
            c.lineTo(w / 2 + Math.cos(a) * h * (i % 5 ? 0.8 : 0.86), h * 1.08 + Math.sin(a) * h * (i % 5 ? 0.8 : 0.86));
            c.stroke();
          }
          c.fillStyle = '#2b1c0c';
          c.fillRect(w * 0.42, h * 0.62, w * 0.16, 5);
        }}
      />
      <group ref={needle} position={[0, -0.4, 0.02]} rotation={[0, 0, 0.7]}>
        <mesh position={[0, 0.32, 0]} raycast={() => undefined}>
          <boxGeometry args={[0.016, 0.62, 0.01]} />
          <meshBasicMaterial color="#1c0f05" />
        </mesh>
      </group>
    </group>
  );
}

/** A reel-to-reel recorder, its microphone, and the wave it is taking down. */
export function SoundExhibit({ wake }: ExhibitProps) {
  const reels = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  useFrame((_, dt) => {
    const w = wake.current;
    if (!w.live || !w.since && w.k === 0 && w.t === 0) return;
    const speed = (0.55 + 1.9 * w.k) * Math.min(dt, 0.05);
    reels.forEach((r, i) => (r.current!.rotation.z += speed / PACK[i]));
  });
  return (
    <group>
      <group position={[-0.35, 0.04, -0.75]} rotation={[-0.14, 0, 0]}>
        <Forged name="deck" make={forgeDeck} />
        {REELS.map((x, i) => (
          <group key={x} ref={reels[i]} position={[x, REEL_Y, FACE]}>
            <Forged name={`reel${i}`} make={(f) => forgeReel(f, PACK[i])} />
          </group>
        ))}
        <Meter x={-2.24} wake={wake} lag={0} />
        <Meter x={-0.98} wake={wake} lag={0.35} />
      </group>
      <group position={[3.05, 0, 1.25]} rotation={[0, -0.35, 0]}>
        <Forged name="microphone" make={forgeMicrophone} />
      </group>
      <Scope wake={wake} />
    </group>
  );
}
