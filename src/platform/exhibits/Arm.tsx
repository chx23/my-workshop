import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../three/kit/Engraving.tsx';
import { Block } from '../three/kit/displays.tsx';
import { Forged, lamp, roundedRect, type Forge } from './forge.tsx';
import { apply, errand, SOLVED, type Board } from './slide.ts';
import { ramp, smooth, type ExhibitProps } from './wake.ts';

const BASE: readonly [number, number, number] = [-2.45, 0, -0.75];
const SHOULDER = 1.95;
const L1 = 2.9, L2 = 2.95, TOOL = 0.92;
const CELL = 1.08;
const TRAY = { at: [1.15, 1.36, 0.85] as const, tilt: 0.62 };
const ORANGE = '#d9662b';

function forgeTurret(f: Forge) {
  f.turned('blackSteel', [[0, 0.42], [1.05, 0.42], [1.16, 0.34], [1.16, 0.1], [1.3, 0.05], [1.3, 0]]);
  f.ring('brass', 1.12, 0.035, [0, 0.42, 0]);
  for (let k = 0; k < 8; k += 1) f.rod('steel', 0.075, 0.08, [1.0 * Math.cos(k * 0.785 + 0.4), 0.44, 1.0 * Math.sin(k * 0.785 + 0.4)], { sides: 6 });
}
function forgeColumn(f: Forge) {
  f.turned('enamel', [[0, 1.05], [0.62, 1.05], [0.7, 0.96], [0.82, 0.2], [0.88, 0.02], [0.88, 0]], [0, 0.44, 0], { tint: ORANGE });
  for (const z of [-0.52, 0.52]) {
    const s = new THREE.Shape();
    s.moveTo(-0.55, 0);
    s.lineTo(0.55, 0);
    s.lineTo(0.46, 0.75);
    s.absarc(0, 0.75, 0.46, 0, Math.PI, false);
    s.closePath();
    f.cut('enamel', s, 0.22, [0, SHOULDER - 0.75, z - 0.11], { tint: ORANGE, bevel: 0.04 });
    f.rod('blackSteel', 0.36, 0.1, [0, SHOULDER, z + Math.sign(z) * 0.14], { rot: [Math.PI / 2, 0, 0] });
    f.rod('brass', 0.16, 0.05, [0, SHOULDER, z + Math.sign(z) * 0.2], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  f.rod('steel', 0.3, 1.1, [0, SHOULDER, 0], { rot: [Math.PI / 2, 0, 0] });
  f.block('blackSteel', [0.7, 0.74, 0.72], [-0.92, 0.96, 0], { r: 0.1 });
  for (let i = 0; i < 6; i += 1) f.block('steel', [0.04, 0.6, 0.76], [-0.7 - i * 0.09, 0.96, 0], { r: 0.01 });
}
/** A link lies along +x between two pivots. */
function link(length: number, a: number, b: number) {
  const s = new THREE.Shape();
  const slope = Math.asin((a - b) / length);
  s.absarc(0, 0, a, Math.PI / 2 - slope, Math.PI * 1.5 + slope, false);
  s.absarc(length, 0, b, -Math.PI / 2 + slope, Math.PI / 2 - slope, false);
  s.closePath();
  return s;
}
function forgeUpper(f: Forge) {
  const s = link(L1, 0.5, 0.4);
  const slot = new THREE.Path(roundedRect(1.35, 0.24, 0.11).getPoints(8).map((p) => new THREE.Vector2(p.x + 1.42, p.y)).reverse());
  s.holes.push(slot);
  f.cut('enamel', s, 0.6, [0, 0, -0.3], { tint: ORANGE, bevel: 0.06 });
  f.block('blackSteel', [1.5, 0.34, 0.12], [1.42, 0, 0], { r: 0.03 });
  for (const z of [-0.34, 0.34]) {
    f.rod('blackSteel', 0.34, 0.08, [L1, 0, z], { rot: [Math.PI / 2, 0, 0] });
    f.rod('brass', 0.2, 0.06, [L1, 0, z * 1.12], { rot: [Math.PI / 2, 0, 0] });
  }
  f.tube('rubber', [[0.1, 0.4, 0.36], [0.8, 0.66, 0.42], [2.0, 0.62, 0.42], [L1 - 0.1, 0.46, 0.4]], 0.06, { steps: 40 });
  for (const x of [0.8, 2.0]) f.block('steel', [0.1, 0.2, 0.2], [x, 0.54, 0.36], { r: 0.03 });
}
function forgeFore(f: Forge) {
  f.cut('enamel', link(L2, 0.4, 0.25), 0.44, [0, 0, -0.22], { tint: ORANGE, bevel: 0.05 });
  f.rod('blackSteel', 0.36, 0.66, [-0.52, 0.04, 0], { rot: [0, 0, Math.PI / 2] });
  f.ring('brass', 0.365, 0.03, [-0.3, 0.04, 0], { rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 4; i += 1) f.ring('steel', 0.365, 0.016, [-0.5 - i * 0.09, 0.04, 0], { rot: [0, 0, Math.PI / 2] });
  f.block('ceramic', [1.1, 0.26, 0.02], [1.42, 0, 0.225], { r: 0.01, tint: '#f1e8d4' });
  for (const z of [-0.26, 0.26]) f.rod('blackSteel', 0.21, 0.07, [L2, 0, z], { rot: [Math.PI / 2, 0, 0] });
  f.tube('rubber', [[0, 0.44, 0.16], [0.9, 0.52, 0.2], [2.1, 0.4, 0.18], [L2, 0.2, 0.12]], 0.045, { steps: 40 });
}
/** Points down its own −y; the pads end at the tile. */
function forgeTool(f: Forge) {
  f.rod('blackSteel', 0.23, 0.3, [0, -0.06, 0]);
  f.rod('brass', 0.25, 0.05, [0, -0.22, 0]);
  f.block('steel', [0.74, 0.16, 0.36], [0, -0.33, 0], { r: 0.04 });
}
function forgeFinger(f: Forge) {
  f.block('aluminium', [0.09, 0.42, 0.24], [0, -0.58, 0], { r: 0.02 });
  f.block('rubber', [0.05, 0.16, 0.24], [0, -0.76, 0]);
}
function forgeTray(f: Forge) {
  const w = CELL * 3 + 0.16;
  f.block('walnut', [w + 0.5, 0.22, w + 0.5], [0, -0.2, 0], { r: 0.07 });
  f.block('blackSteel', [w, 0.06, w], [0, -0.09, 0]);
  for (const s of [-1, 1]) {
    f.block('brass', [w + 0.12, 0.2, 0.08], [0, 0.0, (s * (w + 0.06)) / 2], { r: 0.02 });
    f.block('brass', [0.08, 0.2, w + 0.12], [(s * (w + 0.06)) / 2, 0.0, 0], { r: 0.02 });
  }
}
function forgeEasel(f: Forge) {
  const [x, , z] = TRAY.at;
  for (const s of [-1, 1]) {
    const e = new THREE.Shape();
    e.moveTo(-1.75, 0);
    e.lineTo(1.75, 0);
    e.lineTo(1.75, 0.16);
    e.lineTo(-1.5, 2.36);
    e.lineTo(-1.75, 2.36);
    e.closePath();
    f.cut('blackSteel', e, 0.16, [x + s * 1.25 + 0.08, 0, z - 0.05], { rot: [0, -Math.PI / 2, 0], bevel: 0.03 });
  }
  f.rod('steel', 0.07, 2.6, [x, 0.5, z - 1.4], { rot: [0, 0, Math.PI / 2] });
}
const cellAt = (i: number): [number, number] => [((i % 3) - 1) * CELL, (Math.floor(i / 3) - 1) * CELL];

const PLAN = errand(14, 5);
const SLIDES = [...PLAN.home, ...PLAN.away];
/** The board before each slide, so any moment can be drawn without replaying. */
const BOARDS: readonly Board[] = SLIDES.reduce<Board[]>((all, s) => [...all, apply(all[all.length - 1], s)], [PLAN.start]);

const n = new THREE.Vector3(0, Math.cos(TRAY.tilt), Math.sin(TRAY.tilt));
const along = new THREE.Vector3(0, -Math.sin(TRAY.tilt), Math.cos(TRAY.tilt));
const tip = new THREE.Vector3(), wrist = new THREE.Vector3();

/** A small robot sorting numbered tiles. Every slide is a legal move, there and back. */
export function ArmExhibit({ wake, mini = false }: ExhibitProps) {
  const column = useRef<THREE.Group>(null), upper = useRef<THREE.Group>(null), fore = useRef<THREE.Group>(null), tool = useRef<THREE.Group>(null), left = useRef<THREE.Group>(null), right = useRef<THREE.Group>(null), ready = useRef<THREE.Mesh>(null);
  const tiles = useRef<(THREE.Group | null)[]>([]);
  const s = useRef({ step: 0, t: 0, set: false });
  const glow = useMemo(() => [new THREE.Color('#7ed79a').multiplyScalar(1.8), new THREE.Color('#ffc65a').multiplyScalar(1.8)], []);
  useFrame((_, raw) => {
    const w = wake.current, o = s.current;
    if (!w.live && o.set) return;
    o.set = true;
    if (w.since > 50) Object.assign(o, { step: 9, t: 0.6 });
    else o.t += Math.min(raw, 0.05) * (0.42 + 0.62 * w.k);
    // rests a moment whenever the board is in order
    const solved = o.step === PLAN.home.length;
    if (o.t >= (solved ? 1.7 : 1)) {
      o.t = 0;
      o.step = (o.step + 1) % SLIDES.length;
    }
    const t = solved ? Math.max(0, o.t - 0.7) : o.t;
    const { tile, from, to } = SLIDES[o.step];
    const board = BOARDS[o.step];
    const before = SLIDES[(o.step + SLIDES.length - 1) % SLIDES.length].to;
    const [ax, az] = cellAt(before), [bx, bz] = cellAt(from), [cx, cz] = cellAt(to);
    const go = smooth(t / 0.34), drag = ramp(t, 0.46, 0.84);
    const u = THREE.MathUtils.lerp(THREE.MathUtils.lerp(ax, bx, go), cx, drag);
    const v = THREE.MathUtils.lerp(THREE.MathUtils.lerp(az, bz, go), cz, drag);
    const down = ramp(t, 0.32, 0.45) * (1 - ramp(t, 0.86, 0.98));
    const height = 0.14 + (1 - down) * (0.42 + 0.3 * Math.sin(Math.PI * go));
    board.forEach((value, i) => {
      const g = value ? tiles.current[value - 1] : null;
      if (!g) return;
      if (value === tile) g.position.set(THREE.MathUtils.lerp(bx, cx, drag), 0.03 + 0.03 * down, THREE.MathUtils.lerp(bz, cz, drag));
      else {
        const [x, z] = cellAt(i);
        g.position.set(x, 0.03, z);
      }
    });
    // the wrist hangs above the tile, square to the tilted board
    tip.set(TRAY.at[0] + u, TRAY.at[1], TRAY.at[2]).addScaledVector(along, v).addScaledVector(n, height);
    wrist.copy(tip).addScaledVector(n, TOOL);
    const dx = wrist.x - BASE[0], dz = wrist.z - BASE[2], dy = wrist.y - SHOULDER;
    const reach = Math.hypot(dx, dz), d = Math.min(L1 + L2 - 0.01, Math.hypot(reach, dy));
    const lift = Math.atan2(dy, reach) + Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
    const bend = Math.acos((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)) - Math.PI;
    column.current!.rotation.y = -Math.atan2(dz, dx);
    upper.current!.rotation.z = lift;
    fore.current!.rotation.z = bend;
    tool.current!.position.copy(wrist);
    const grip = 0.33 - 0.06 * down;
    left.current!.position.x = -grip;
    right.current!.position.x = grip;
    (ready.current!.material as THREE.MeshBasicMaterial).color.copy(glow[solved ? 0 : 1]);
  });
  return (
    <group>
      <group position={[...BASE]}>
        <Forged name="turret" make={forgeTurret} />
        <group ref={column}>
          <Forged name="column" make={forgeColumn} />
          <mesh ref={ready} position={[0, 1.18, 0.78]} raycast={() => undefined}><sphereGeometry args={[0.07, 16, 12]} /><meshBasicMaterial toneMapped={false} /></mesh>
          <group ref={upper} position={[0, SHOULDER, 0]}>
            <Forged name="upper-arm" make={forgeUpper} />
            <group ref={fore} position={[L1, 0, 0]}>
              <Forged name="forearm" make={forgeFore} />
            </group>
          </group>
        </group>
      </group>
      <group ref={tool} rotation={[TRAY.tilt, 0, 0]}>
        <Forged name="tool" make={forgeTool} />
        <group ref={left}><Forged name="finger" make={forgeFinger} /></group>
        <group ref={right}><Forged name="finger" make={forgeFinger} /></group>
      </group>
      <Forged name="easel" make={forgeEasel} />
      <group position={[...TRAY.at]} rotation={[TRAY.tilt, 0, 0]}>
        <Forged name="tray" make={forgeTray} />
        {SOLVED.slice(0, 8).map((value, i) => (
          <group key={value} ref={(g) => void (tiles.current[i] = g)}>
            <Block size={[CELL * 0.94, 0.2, CELL * 0.94]} bevel={0.06} mat="ceramic" />
            {!mini && <Engraving text={String(value)} height={0.92} color="#20160c" weight={700} position={[0, 0.102, 0]} rotation={[-Math.PI / 2, 0, 0]} />}
            {/* the knob the pads close on */}
            <mesh position={[0, 0.104, 0]} rotation={[-Math.PI / 2, 0, 0]} material={lamp('#c88a45', 0.8)} raycast={() => undefined}><ringGeometry args={[0.4, 0.425, 40]} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
