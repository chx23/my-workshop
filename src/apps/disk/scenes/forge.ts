import * as THREE from 'three';
import { Forge, roundedRect, type Piece } from '../../../platform/exhibits/forge.tsx';
import { rng } from '../../../platform/three/textures.ts';
import { ARM, PIVOT, PLATTER } from './layout.ts';

/** Everything of the disk that is cut, turned or cast. Built once for the scene and given back with it. */

/** Heights of the platters along the spindle, the one we read on top. */
export const DECKS = [0, -0.3, -0.6] as const;
const RAIL = Math.PI / 2;

function chassis(f: Forge) {
  const [px, py] = PIVOT;
  f.cut('blackSteel', roundedRect(9.5, 6.7, 0.34), 0.34, [1.35, 0, -1.22], { bevel: 0.06 });
  const wall = roundedRect(9.5, 6.7, 0.34);
  const well = new THREE.Path();
  const at = (x: number, y: number): [number, number] => [x - 1.35, y];
  well.absarc(...at(0, 0), PLATTER + 0.15, 0.7, Math.PI * 2 - 0.88, false);
  well.lineTo(...at(2.6, -3.08));
  well.lineTo(...at(5.55, -3.08));
  well.quadraticCurveTo(...at(5.85, -3.08), ...at(5.85, -2.78));
  well.lineTo(...at(5.85, 0.55));
  well.lineTo(...at(4.75, 1.75));
  well.lineTo(...at(2.75, 2.1));
  well.closePath();
  wall.holes.push(well);
  f.cut('aluminium', wall, 1.2, [1.35, 0, -0.9], { bevel: 0.05, curve: 72, tint: '#7c858d' });
  // a machined step for the gasket, all the way round
  const lip = roundedRect(9.34, 6.54, 0.28);
  lip.holes.push(roundedRect(9.24, 6.44, 0.24));
  f.cut('blackSteel', lip, 0.02, [1.35, 0, 0.297], { bevel: 0 });
  for (const [x, y] of [[-3.05, 3.02], [1.6, 3.1], [5.75, 3.02], [5.95, 0.05], [5.75, -3.1], [1.35, -3.16], [-3.05, -3.02]] as const) {
    f.rod('steel', 0.17, 0.03, [x, y, 0.31], { rot: [RAIL, 0, 0] });
    f.rod('blackSteel', 0.12, 0.045, [x, y, 0.32], { rot: [RAIL, 0, 0] });
    f.rod('steel', 0.075, 0.06, [x, y, 0.322], { rot: [RAIL, 0, 0], sides: 6 });
  }
  // the lower magnet of the voice coil, on its iron yoke; the upper one is off, so the coil can be seen
  const fan = (r0: number, r1: number, half: number) => {
    const s = new THREE.Shape();
    s.absarc(px, py, r1, -0.72 - half, -0.72 + half, false);
    s.absarc(px, py, r0, -0.72 + half, -0.72 - half, true);
    return s;
  };
  f.cut('blackSteel', fan(0.62, 1.5, 0.66), 0.12, [0, 0, -0.6], { bevel: 0.03, curve: 30 });
  f.cut('steel', fan(0.7, 1.42, 0.6), 0.16, [0, 0, -0.48], { bevel: 0.03, curve: 30, tint: '#d5dbe0' });
  for (const a of [-1.36, -0.08]) f.rod('steel', 0.1, 0.6, [px + 1.38 * Math.cos(a), py + 1.38 * Math.sin(a), -0.3], { rot: [RAIL, 0, 0] });
  for (const a of [-1.36, -0.08]) f.rod('blackSteel', 0.055, 0.02, [px + 1.38 * Math.cos(a), py + 1.38 * Math.sin(a), 0.01], { rot: [RAIL, 0, 0], sides: 6 });
  // stops for the arm, a breather filter, the connector and its ribbon
  f.rod('rubber', 0.11, 0.5, [px - 0.95, py - 0.62, -0.55], { rot: [RAIL, 0, 0] });
  f.block('ceramic', [0.62, 0.95, 0.3], [2.95, -2.55, -0.45], { r: 0.06, tint: '#8d8a80' });
  f.block('plastic', [1.05, 0.44, 0.3], [5.15, 0.2, -0.45], { r: 0.04, tint: '#1b2026', rot: [0, 0, -0.82] });
  for (let i = 0; i < 9; i += 1) f.block('brass', [0.045, 0.24, 0.03], [4.88 + i * 0.066, 0.5 - i * 0.071, -0.285], { rot: [0, 0, -0.82] });
  f.tube('plastic', [[4.95, 0.05, -0.28], [4.75, -0.2, 0.12], [4.95, -0.62, 0.2], [4.86, -1.05, -0.05], [4.62, -1.22, -0.1]], 0.05, { tint: '#b87333', steps: 36 });
}

function hub(f: Forge) {
  f.rod('aluminium', 0.98, 0.16, [0, 0, 0.09], { rot: [RAIL, 0, 0], tint: '#959ea6' });
  f.ring('steel', 0.98, 0.028, [0, 0, 0.17], { rot: [RAIL, 0, 0] });
  f.ring('blackSteel', 0.68, 0.012, [0, 0, 0.172], { rot: [RAIL, 0, 0] });
  f.rod('blackSteel', 0.3, 0.05, [0, 0, 0.18], { rot: [RAIL, 0, 0] });
  f.rod('steel', 0.2, 0.07, [0, 0, 0.19], { rot: [RAIL, 0, 0] });
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3, x = 0.5 * Math.cos(a), y = 0.5 * Math.sin(a);
    f.rod('steel', 0.115, 0.05, [x, y, 0.19], { rot: [RAIL, 0, 0] });
    f.rod('blackSteel', 0.06, 0.02, [x, y, 0.212], { rot: [RAIL, 0, 0], sides: 6 });
  }
  // drilled once off centre, for the balance: also the only mark by which a mirror is seen to turn
  f.rod('blackSteel', 0.05, 0.02, [0.83, 0, 0.172], { rot: [RAIL, 0, 0] });
}

function blade(): THREE.Shape {
  const s = new THREE.Shape();
  const tip = ARM - 0.62;
  s.moveTo(-0.1, -0.46);
  s.lineTo(0.62, -0.4);
  s.lineTo(tip, -0.1);
  s.lineTo(tip, 0.1);
  s.lineTo(0.62, 0.4);
  s.lineTo(-0.1, 0.46);
  s.closePath();
  for (const [x, w, h] of [[1.0, 0.46, 0.36], [1.66, 0.5, 0.25], [2.26, 0.4, 0.16]] as const) {
    const hole = new THREE.Path();
    hole.moveTo(x - w / 2, -h / 2);
    hole.lineTo(x - w / 2, h / 2);
    hole.lineTo(x + w / 2, h * 0.36);
    hole.lineTo(x + w / 2, -h * 0.36);
    hole.closePath();
    s.holes.push(hole);
  }
  return s;
}
/** The comb of arms, along +x from the pivot. */
function comb(f: Forge) {
  const s = blade();
  for (const [i, z] of [0.12, -0.18, -0.48, -0.78].entries()) {
    f.cut('aluminium', s, 0.075, [0, 0, z], { bevel: 0.014, tint: i ? '#69727a' : '#9aa3ab' });
    f.block('steel', [0.74, 0.11, 0.016], [ARM - 0.36, 0, z - 0.005], { rot: [0, 0.075, 0], r: 0.006 });
  }
  f.block('ceramic', [0.15, 0.17, 0.05], [ARM, 0, 0.068], { tint: '#14181d', r: 0.012 });
  f.rod('aluminium', 0.5, 1.08, [0, 0, -0.33], { rot: [RAIL, 0, 0], tint: '#8b949c' });
  f.ring('steel', 0.44, 0.026, [0, 0, 0.21], { rot: [RAIL, 0, 0] });
  f.rod('blackSteel', 0.3, 0.05, [0, 0, 0.215], { rot: [RAIL, 0, 0] });
  f.rod('brass', 0.22, 0.05, [0, 0, 0.235], { rot: [RAIL, 0, 0] });
  f.block('blackSteel', [0.26, 0.05, 0.02], [0, 0, 0.262], { rot: [0, 0, 0.7], r: 0.006 });
  // the coil that drives it
  const ring = new THREE.Shape();
  ring.moveTo(-0.44, -0.4);
  ring.lineTo(-1.32, -0.74);
  ring.quadraticCurveTo(-1.52, 0, -1.32, 0.74);
  ring.lineTo(-0.44, 0.4);
  ring.closePath();
  const inner = new THREE.Path();
  inner.moveTo(-0.66, -0.2);
  inner.lineTo(-0.66, 0.2);
  inner.lineTo(-1.16, 0.44);
  inner.quadraticCurveTo(-1.26, 0, -1.16, -0.44);
  inner.closePath();
  ring.holes.push(inner);
  f.cut('copper', ring, 0.2, [0, 0, -0.27], { bevel: 0.05 });
  const frame = new THREE.Shape();
  frame.moveTo(-0.3, -0.5);
  frame.lineTo(-1.42, -0.88);
  frame.quadraticCurveTo(-1.66, 0, -1.42, 0.88);
  frame.lineTo(-0.3, 0.5);
  frame.closePath();
  const open = new THREE.Path();
  open.moveTo(-0.46, -0.42);
  open.lineTo(-0.46, 0.42);
  open.lineTo(-1.35, 0.77);
  open.quadraticCurveTo(-1.55, 0, -1.35, -0.77);
  open.closePath();
  frame.holes.push(open);
  f.cut('plastic', frame, 0.16, [0, 0, -0.25], { bevel: 0.02, tint: '#23282f' });
}

const forged = (make: (f: Forge) => void): readonly Piece[] => {
  const f = new Forge();
  make(f);
  return f.done();
};

/** Bright spokes on a turned disc. It stands still while the disk turns, as reflections do. */
function sheen(): THREE.CanvasTexture {
  const size = 1024, el = document.createElement('canvas');
  el.width = el.height = size;
  const c = el.getContext('2d')!, r = size / 2;
  const g = c.createConicGradient(0.35, r, r);
  for (let i = 0; i <= 96; i += 1) {
    const a = i / 96;
    const v = 0.3 + 0.55 * Math.max(0, Math.cos(a * Math.PI * 4)) ** 10 + 0.16 * Math.max(0, Math.cos(a * Math.PI * 10 + 1)) ** 14;
    const k = Math.round(Math.min(1, v) * 255);
    g.addColorStop(a, `rgb(${k},${Math.min(255, k + 3)},${Math.min(255, k + 8)})`);
  }
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  const next = rng(7);
  for (let i = 0; i < 260; i += 1) {
    c.strokeStyle = `rgba(${next() < 0.5 ? '0,0,0' : '255,255,255'},${0.015 + next() * 0.035})`;
    c.lineWidth = 0.6 + next() * 1.4;
    c.beginPath();
    c.arc(r, r, r * (0.3 + next() * 0.7), 0, 7);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function forgeDisk() {
  const map = sheen();
  const pieces = { chassis: forged(chassis), hub: forged(hub), comb: forged(comb) };
  const ghost = new THREE.ExtrudeGeometry(blade(), { depth: 0.05, bevelEnabled: false });
  const platter = new THREE.CylinderGeometry(PLATTER, PLATTER, 0.055, 160);
  platter.rotateX(RAIL);
  // a mirror in a dim room is black: the turned sheen carries a little light of its own
  const mirror = new THREE.MeshStandardMaterial({ map, emissiveMap: map, color: '#aab6c0', emissive: '#8ea4b4', emissiveIntensity: 0.16, metalness: 1, roughness: 0.24, envMapIntensity: 0.95 });
  const aim = new THREE.MeshBasicMaterial({ color: '#ffc65a', transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false });
  return {
    pieces,
    ghost,
    platter,
    mirror,
    aim,
    dispose() {
      Object.values(pieces).flat().forEach((p) => p.geometry.dispose());
      [map, ghost, platter, mirror, aim].forEach((x) => x.dispose());
    },
  };
}
export type DiskParts = ReturnType<typeof forgeDisk>;
