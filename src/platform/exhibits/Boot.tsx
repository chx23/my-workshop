import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type Ref } from 'react';
import * as THREE from 'three';
import { Engraving } from '../three/kit/Engraving.tsx';
import { material } from '../three/kit/materials.ts';
import { Forged, lamp, printed, roundedRect, type Forge } from './forge.tsx';
import { ramp, type ExhibitProps } from './wake.ts';

const W = 6.0, H = 6.1, D = 2.7;
const DIMMS = [0.72, 1.02, 1.32, 1.62] as const;
/** Seconds after waking at which each part comes alive, in the order a real machine starts. */
const POWER = 0.25, FAN = 0.5, CPU = 1.0, MEMORY = 1.6, DISK = 3.3, KERNEL = 4.3;
const LOOP = 12;

/** The shell throws no shadow of its own, or the key light would never reach the board. */
function forgeShell(f: Forge) {
  const shell = roundedRect(W, H, 0.22);
  shell.holes.push(new THREE.Path(roundedRect(W - 0.24, H - 0.24, 0.12).getPoints(8).reverse()));
  f.cut('aluminium', shell, D, [0, H / 2 + 0.2, -D / 2], { bevel: 0.04, tint: '#7c8796' });
}
function forgeCase(f: Forge) {
  const z0 = -D / 2;
  f.block('blackSteel', [W - 0.2, H - 0.2, 0.08], [0, H / 2 + 0.2, z0 + 0.06], { tint: '#1b1f27' });
  // brass-edged opening where the side panel came off
  for (const s of [-1, 1]) {
    f.block('steel', [W - 0.5, 0.05, 0.05], [0, H / 2 + 0.2 + s * (H / 2 - 0.09), D / 2 + 0.01], { r: 0.01 });
    for (const x of [-2.6, 0, 2.6]) f.rod('brass', 0.055, 0.05, [x, H / 2 + 0.2 + s * (H / 2 - 0.09), D / 2 + 0.03], { rot: [Math.PI / 2, 0, 0] });
  }
  for (const x of [-2.4, 2.4]) for (const z of [-0.9, 0.9]) f.rod('rubber', 0.2, 0.24, [x, 0.1, z], { r2: 0.26 });
  // drive cage and front fan on the right
  f.block('steel', [0.05, 5.5, 2.2], [1.98, 3.2, -0.1], { tint: '#5a626e' });
  for (const y of [1.2, 1.95]) {
    f.block('aluminium', [0.86, 0.5, 1.9], [2.44, y, -0.1], { r: 0.04 });
    f.block('ceramic', [0.6, 0.34, 0.02], [2.44, y, 0.86], { tint: '#d8d2c2' });
  }
  // power supply with its label and grille
  f.block('blackSteel', [2.3, 1.25, 2.2], [-1.68, 0.98, -0.1], { r: 0.05 });
  f.block('enamel', [1.5, 0.66, 0.02], [-1.9, 0.98, 1.01], { tint: '#c9a24a', r: 0.02 });
  // motherboard on its standoffs
  for (const x of [-2.5, -0.4, 1.7]) for (const y of [1.95, 3.9, 5.8]) f.rod('brass', 0.07, 0.22, [x, y, z0 + 0.2], { rot: [Math.PI / 2, 0, 0] });
  f.block('plastic', [4.5, 4.25, 0.08], [-0.42, 3.98, z0 + 0.34], { tint: '#123129' });
  // rear ports, power stages, chipset, slots
  f.block('steel', [0.5, 1.7, 0.6], [-2.42, 5.1, z0 + 0.66], { r: 0.03 });
  for (let i = 0; i < 6; i += 1) {
    f.block('ceramic', [0.22, 0.22, 0.2], [-1.95, 5.6 - i * 0.28, z0 + 0.46], { tint: '#7d838c', r: 0.03 });
    f.rod('aluminium', 0.09, 0.3, [-1.68, 5.6 - i * 0.28, z0 + 0.52], { rot: [Math.PI / 2, 0, 0] });
  }
  f.block('aluminium', [0.34, 1.7, 0.42], [-1.36, 4.9, z0 + 0.58], { r: 0.04 });
  for (let i = 0; i < 7; i += 1) f.block('blackSteel', [0.36, 0.05, 0.44], [-1.36, 4.2 + i * 0.23, z0 + 0.6]);
  f.block('aluminium', [0.82, 0.82, 0.2], [1.1, 2.6, z0 + 0.48], { r: 0.05 });
  for (let i = 0; i < 5; i += 1) f.block('blackSteel', [0.84, 0.04, 0.05], [1.1, 2.34 + i * 0.13, z0 + 0.59]);
  for (const y of [2.05, 3.2]) f.block('ceramic', [2.5, 0.13, 0.2], [-0.9, y, z0 + 0.48], { tint: '#cfc8b6', r: 0.02 });
  for (const x of DIMMS) f.block('plastic', [0.13, 1.95, 0.22], [x, 4.72, z0 + 0.46], { tint: '#0d1015', r: 0.02 });
  f.rod('steel', 0.28, 0.07, [0.3, 2.62, z0 + 0.44], { rot: [Math.PI / 2, 0, 0] });
  // processor cooler: fin stack on heat pipes
  for (let i = 0; i < 15; i += 1) f.block('aluminium', [1.36, 0.035, 0.86], [-0.28, 4.05 + i * 0.1, z0 + 1.12], { r: 0.008 });
  for (const x of [-0.72, -0.44, -0.14, 0.14]) f.rod('copper', 0.05, 1.66, [x, 4.75, z0 + 1.0]);
  f.block('copper', [0.8, 0.8, 0.22], [-0.28, 4.72, z0 + 0.52], { r: 0.03 });
  // graphics card lying across the board
  f.block('blackSteel', [3.5, 0.92, 0.1], [-0.62, 3.2, z0 + 1.02], { rot: [Math.PI / 2, 0, 0], r: 0.02 });
  f.block('plastic', [3.4, 0.36, 1.22], [-0.62, 3.0, z0 + 1.16], { tint: '#262b35', r: 0.1 });
  f.block('brass', [3.42, 0.05, 0.05], [-0.62, 3.02, z0 + 1.78], { r: 0.015 });
  f.block('steel', [0.07, 1.0, 1.0], [-2.42, 3.05, z0 + 0.92]);
  // cables
  const loom = (points: [number, number, number][], tint: string, n: number, gap: number) => {
    for (let k = 0; k < n; k += 1) f.tube('rubber', points.map(([x, y, z]) => [x + (k - (n - 1) / 2) * gap, y, z + (k % 2) * 0.03] as const), 0.038, { tint, steps: 34 });
  };
  loom([[-0.7, 1.35, 0.5], [0.4, 1.2, 0.7], [1.6, 1.7, 0.3], [1.86, 3.2, -0.4], [1.86, 3.9, -0.86]], '#d8903a', 7, 0.075);
  loom([[-0.8, 1.5, 0.2], [0.2, 2.1, 0.5], [0.95, 2.5, 0.2], [0.75, 2.95, -0.1]], '#2b3038', 4, 0.08);
  loom([[2.1, 1.35, 0.3], [1.75, 1.7, 0.35], [1.6, 2.1, -0.3], [1.35, 2.35, -0.8]], '#c03a2c', 1, 0.1);
  loom([[2.1, 2.05, 0.3], [1.8, 2.15, 0.25], [1.62, 2.2, -0.3], [1.4, 2.5, -0.8]], '#c03a2c', 1, 0.1);
  // front face: vents, button bezel
  for (let i = 0; i < 12; i += 1) f.block('blackSteel', [0.05, 0.08, 1.7], [W / 2 + 0.03, 1.2 + i * 0.2, 0], { tint: '#0c0e12' });
}
function forgePanel(f: Forge) {
  // the panel that came off leans against the case
  f.cut('blackSteel', roundedRect(2.6, 4.2, 0.12), 0.07, [0, 0, 0], { bevel: 0.015 });
  for (const s of [-1, 1]) for (let k = -1; k <= 1; k += 1) f.rod('brass', 0.05, 0.04, [s * 1.18, k * 1.85, 0.08], { rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 11; i += 1) f.block('blackSteel', [1.5, 0.07, 0.03], [0, 0.6 + i * 0.13, 0.08], { tint: '#0b0d11' });
}
function forgeFanFrame(f: Forge, r: number) {
  const s = roundedRect(r * 2 + 0.16, r * 2 + 0.16, 0.12);
  const h = new THREE.Path();
  h.absarc(0, 0, r, 0, Math.PI * 2, true);
  s.holes.push(h);
  f.cut('plastic', s, 0.24, [0, 0, 0], { bevel: 0.02, tint: '#1b1f27' });
  for (const a of [0.785, 2.356, 3.927, 5.498]) f.rod('steel', 0.045, 0.03, [(r + 0.02) * 1.18 * Math.cos(a), (r + 0.02) * 1.18 * Math.sin(a), 0.25], { rot: [Math.PI / 2, 0, 0] });
}
function forgeBlades(f: Forge, r: number) {
  f.rod('blackSteel', r * 0.3, 0.2, [0, 0, 0.12], { rot: [Math.PI / 2, 0, 0] });
  f.rod('brass', r * 0.17, 0.02, [0, 0, 0.23], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 9; k += 1) {
    const s = new THREE.Shape();
    s.moveTo(r * 0.26, -0.05);
    s.quadraticCurveTo(r * 0.7, -r * 0.24, r * 0.95, -r * 0.1);
    s.lineTo(r * 0.93, r * 0.24);
    s.quadraticCurveTo(r * 0.6, r * 0.1, r * 0.26, 0.09);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false, curveSegments: 8 });
    g.rotateX(0.42);
    g.translate(0, 0, 0.1);
    f.add('plastic', g, { rot: [0, 0, (k / 9) * Math.PI * 2], tint: '#8b95a5' });
    g.dispose();
  }
}
function forgeMonitor(f: Forge) {
  f.block('ceramic', [3.0, 2.3, 0.7], [0, 0, -0.42], { r: 0.16, tint: '#d9d1bd' });
  f.block('ceramic', [2.3, 1.7, 0.7], [0, 0, -0.95], { r: 0.2, tint: '#c9c0aa' });
  f.block('blackSteel', [2.62, 1.92, 0.08], [0, 0.06, -0.09], { r: 0.06 });
  f.rod('blackSteel', 0.36, 0.3, [0, -1.25, -0.5]);
  f.turned('ceramic', [[0, 0.16], [0.7, 0.14], [0.92, 0.04], [0.92, 0]], [0, -1.52, -0.5], { tint: '#c9c0aa' });
  f.block('enamel', [0.16, 0.08, 0.03], [1.2, -1.02, -0.06], { tint: '#7ed79a' });
}
const board = () =>
  printed(1024, 968, (c, w, h) => {
    c.fillStyle = '#12362d';
    c.fillRect(0, 0, w, h);
    c.lineWidth = 3;
    for (let i = 0; i < 120; i += 1) {
      // fixed pseudo-random traces: runs with one 45 degree jog
      const r = (k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;
      const x = r(1) * w, y = r(2) * h, len = 60 + r(3) * 240, jog = 20 + r(4) * 40;
      c.strokeStyle = r(5) > 0.5 ? 'rgba(74,150,118,0.55)' : 'rgba(40,98,78,0.8)';
      for (let k = 0; k < 3; k += 1) {
        c.beginPath();
        if (r(6) > 0.5) {
          c.moveTo(x, y + k * 9);
          c.lineTo(x + len, y + k * 9);
          c.lineTo(x + len + jog, y + k * 9 + jog);
        } else {
          c.moveTo(x + k * 9, y);
          c.lineTo(x + k * 9, y + len);
          c.lineTo(x + k * 9 + jog, y + len + jog);
        }
        c.stroke();
      }
    }
    c.fillStyle = '#c9a24a';
    for (let i = 0; i < 260; i += 1) {
      const r = (k: number) => Math.abs(Math.sin(i * 39.346 + k * 11.135) * 24634.6345) % 1;
      c.fillRect(r(1) * w, r(2) * h, 5, 5);
    }
    c.strokeStyle = 'rgba(230,236,226,0.7)';
    c.lineWidth = 3;
    c.strokeRect(300, 120, 360, 360);
  });
function boardMaterial() {
  const map = board();
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.55, metalness: 0 });
}
let boardMat: THREE.MeshStandardMaterial | null = null;
const CHECKS = ['通电', '内存', '磁盘', '内核'] as const;
const CHECK_AT = [CPU, MEMORY + 1.4, DISK + 0.6, KERNEL + 0.5] as const;
const DARK = new THREE.Color('#1a2320');
const tone = new THREE.Color();
/** A lamp that can be dimmed: the colour of its own small material moves between dark and lit. */
function light(mesh: THREE.Mesh | null, on: string, power: number, k: number) {
  if (mesh) (mesh.material as THREE.MeshBasicMaterial).color.copy(DARK).lerp(tone.set(on).multiplyScalar(power), k);
}

/** A tower with its side off. Awake it starts up in the true order: power, fans, processor, memory, disk, kernel. */
export function BootExhibit({ wake, mini = false }: ExhibitProps) {
  const print = useMemo(() => (boardMat ??= boardMaterial()), []);
  const fans = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const power = useRef<THREE.Mesh>(null), core = useRef<THREE.Mesh>(null), drive = useRef<THREE.Mesh>(null), card = useRef<THREE.Mesh>(null), bar = useRef<THREE.Mesh>(null);
  const sticks = useRef<(THREE.Mesh | null)[]>([]);
  const rows = useRef<(THREE.Group | null)[]>([]);
  const lamps = useRef<(THREE.Mesh | null)[]>([]);
  const spin = useRef(0);
  const lit = useRef(-1);
  useFrame((_, raw) => {
    const w = wake.current;
    if (!w.live && lit.current >= 0) return;
    lit.current = w.k;
    // asleep only the standby lamp breathes and one memory lamp walks along the sticks
    const t = w.since > 50 ? 9 : w.since % LOOP;
    const up = (a: number) => w.k * ramp(t, a, a + 0.35);
    spin.current += (0.7 + 17 * up(FAN)) * Math.min(raw, 0.05) * (w.since > 50 ? 0 : 1);
    fans.forEach((r) => (r.current!.rotation.z = -spin.current));
    const breath = 0.35 + 0.3 * Math.sin(w.t * 1.7);
    light(power.current, '#ffd27a', 2.6, Math.max(breath, up(POWER)));
    light(core.current, '#ff8a3c', 2.4, Math.max(0.12, up(CPU)));
    light(card.current, '#6fd9e8', 1.8, Math.max(0.1, up(CPU + 0.3)));
    DIMMS.forEach((_x, i) => {
      const walk = Math.max(0, 1 - Math.abs(((w.t * 0.8) % 5.5) - i - 0.5) * 1.3) * 0.45 * (1 - w.k);
      light(sticks.current[i], '#63e6c4', 2.1, Math.max(0.06, walk, up(MEMORY + i * 0.32)));
    });
    const busy = t > DISK && t < KERNEL + 0.6 ? 0.5 + 0.5 * Math.sign(Math.sin(t * 31) + 0.2 * Math.sin(t * 77)) : 0.1;
    light(drive.current, '#ff7a4a', 2.4, w.k * busy);
    CHECKS.forEach((_c, i) => {
      const k = up(CHECK_AT[i]);
      rows.current[i]!.visible = k > 0.02;
      light(lamps.current[i], '#7ed79a', 1.7, k);
    });
    const full = Math.max(0.001, w.k * ramp(t, CPU, KERNEL + 0.6));
    bar.current!.scale.x = full;
    bar.current!.position.x = 1.04 * full;
  });
  const dot = (ref: Ref<THREE.Mesh>, at: readonly [number, number, number], size: readonly [number, number, number]) => (
    <mesh ref={ref} position={[...at]} raycast={() => undefined}>
      <boxGeometry args={[...size]} />
      <meshBasicMaterial toneMapped={false} color="#1a2320" />
    </mesh>
  );
  const z0 = -D / 2;
  return (
    <group>
      <group position={[-0.5, 0.02, -0.65]} rotation={[0, 0.06, 0]}>
        <Forged name="shell" make={forgeShell} cast={false} />
        <Forged name="case" make={forgeCase} />
        <mesh position={[-0.42, 3.98, z0 + 0.385]} material={print} receiveShadow raycast={() => undefined}><planeGeometry args={[4.46, 4.21]} /></mesh>
        <group position={[-0.28, 4.75, z0 + 1.56]}>
          <Forged name="fan-frame-a" make={(f) => forgeFanFrame(f, 0.72)} />
          <group ref={fans[0]}><Forged name="fan-a" make={(f) => forgeBlades(f, 0.72)} /></group>
        </group>
        {[-1.5, 0.22].map((x, i) => (
          <group key={x} position={[x, 2.8, z0 + 1.24]} rotation={[Math.PI / 2, 0, 0]}>
            <group ref={fans[i + 1]}><Forged name="fan-b" make={(f) => forgeBlades(f, 0.5)} /></group>
          </group>
        ))}
        {dot(core, [-0.28, 4.72, z0 + 0.72], [0.98, 0.98, 0.05])}
        {dot(card, [-0.62, 3.19, z0 + 1.79], [2.7, 0.05, 0.03])}
        {DIMMS.map((x, i) => (
          <group key={x} position={[x, 4.72, z0 + 0.92]}>
            <mesh material={material('blackSteel')} castShadow receiveShadow raycast={() => undefined}><boxGeometry args={[0.1, 1.84, 0.74]} /></mesh>
            {dot((m) => void (sticks.current[i] = m), [0, 0, 0.4], [0.12, 1.8, 0.09])}
          </group>
        ))}
        {dot(drive, [2.44, 2.08, 0.88], [0.4, 0.06, 0.03])}
        <mesh position={[2.62, 5.6, D / 2 + 0.02]} rotation={[Math.PI / 2, 0, 0]} material={material('steel')} raycast={() => undefined}><cylinderGeometry args={[0.2, 0.2, 0.1, 32]} /></mesh>
        <mesh ref={power} position={[2.62, 5.6, D / 2 + 0.08]} raycast={() => undefined}>
          <torusGeometry args={[0.15, 0.026, 10, 32]} />
          <meshBasicMaterial toneMapped={false} />
        </mesh>
      </group>
      <group position={[-3.92, 2.05, 0.55]} rotation={[-0.12, 1.02, 0.12]} scale={0.94}>
        <Forged name="side-panel" make={forgePanel} />
      </group>
      <group position={[2.35, 1.6, 2.05]} rotation={[-0.06, -0.38, 0]}>
        <Forged name="monitor" make={forgeMonitor} />
        <mesh position={[0, 0.06, -0.03]} material={lamp('#07130f')} raycast={() => undefined}><planeGeometry args={[2.46, 1.76]} /></mesh>
        {CHECKS.map((name, i) => (
          <group key={name}>
            {dot((m) => void (lamps.current[i] = m), [-0.98, 0.66 - i * 0.35, 0], [0.13, 0.13, 0.02])}
            <group ref={(g) => void (rows.current[i] = g)}>
              {!mini && <Engraving text={name} glow height={0.36} color="#a9efc6" align="left" position={[-0.78, 0.66 - i * 0.35, 0.01]} />}
            </group>
          </group>
        ))}
        <group position={[-1.04, -0.68, 0]}>
          <mesh ref={bar} raycast={() => undefined}><boxGeometry args={[2.08, 0.06, 0.02]} /><meshBasicMaterial toneMapped={false} color="#ffc65a" /></mesh>
        </group>
      </group>
    </group>
  );
}
