import * as THREE from 'three';
import type { Forge } from '../../../platform/exhibits/forge.tsx';

/** Solid parts of the machine that stand at more than one place. */

/** A black package with legs on both long sides. */
export function chip(f: Forge, x: number, z: number, w: number, d: number, h = 0.5, legs = 10) {
  f.block('plastic', [w, h, d], [x, h / 2 + 0.14, z], { tint: '#14171c', r: 0.07 });
  f.rod('plastic', 0.13, 0.02, [x - w / 2 + 0.32, h + 0.145, z + d / 2 - 0.32], { tint: '#2b3038' });
  for (let i = 0; i < legs; i += 1) for (const s of [-1, 1]) {
    const px = x - w / 2 + ((i + 0.5) * w) / legs;
    f.block('steel', [(w / legs) * 0.42, 0.05, 0.36], [px, 0.05, z + s * (d / 2 + 0.26)], { tint: '#cfd3d8', r: 0.01 });
    f.block('steel', [(w / legs) * 0.42, h * 0.6, 0.06], [px, h * 0.3 + 0.04, z + s * (d / 2 + 0.07)], { tint: '#cfd3d8', r: 0.01 });
  }
}

export const TOWER = { w: 3.05, floors: 8, floor: 0.6, base: 1.02 } as const;
/** A memory module standing in its slot: eight chips one above the other, gold fingers below. */
export function module(f: Forge, floors: number = TOWER.floors) {
  const { w, floor, base } = TOWER, top = base + floors * floor + 0.24;
  f.block('plastic', [w + 1.1, 0.72, 0.86], [0, 0.36, 0], { tint: '#1a1e25', r: 0.06 });
  for (const s of [-1, 1]) {
    f.block('ceramic', [0.42, 1.5, 0.52], [s * (w / 2 + 0.34), 0.85, 0], { tint: '#e2ddcf', r: 0.08 });
    f.block('ceramic', [0.3, 0.3, 0.7], [s * (w / 2 + 0.36), 1.56, 0.04], { tint: '#cfc8b6', r: 0.06 });
  }
  f.block('plastic', [w, top - 0.5, 0.13], [0, (top + 0.5) / 2, 0], { tint: '#0e2a22', r: 0.02 });
  for (let i = 0; i < 20; i += 1) if (i !== 8) f.block('brass', [0.1, 0.34, 0.16], [-w / 2 + 0.14 + i * 0.146, 0.86, 0], { r: 0.01, tint: '#d8ad55' });
  for (let k = 0; k < floors; k += 1) {
    const y = base + (k + 0.5) * floor;
    f.block('plastic', [w - 0.42, floor * 0.8, 0.2], [0, y, 0.15], { tint: '#15181e', r: 0.04 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) f.block('steel', [0.08, 0.05, 0.1], [s * (w / 2 - 0.12), y - 0.16 + i * 0.16, 0.1], { tint: '#cfd3d8', r: 0.01 });
  }
  // the heat spreader behind it, folded over the top
  f.block('blackSteel', [w + 0.04, top - 1.0, 0.1], [0, (top + 1.0) / 2, -0.16], { tint: '#39414c', r: 0.03 });
  for (let i = 0; i < 7; i += 1) f.block('blackSteel', [0.3, 0.42, 0.34], [-w / 2 + 0.26 + i * 0.42, top + 0.12, -0.04], { tint: '#39414c', r: 0.04 });
}
/** Where the lamps of a module stand: four words a floor, from the ground up. */
export const windows = (rows: number = TOWER.floors) => Array.from({ length: rows * 4 }, (_, i) => [((i % 4) - 1.5) * 0.6, TOWER.base + (Math.floor(i / 4) + 0.5) * TOWER.floor, 0.26] as const);

/** The processor on its square: socket, lid, copper pipes, a stack of fins. */
export function plaza(f: Forge, tall = 5.2) {
  f.block('ceramic', [7.6, 0.3, 6.0], [0, 0.15, 0], { tint: '#d9d2c0', r: 0.08 });
  f.block('plastic', [6.9, 0.3, 5.4], [0, 0.4, 0], { tint: '#1b1f26', r: 0.06 });
  // contacts around the lid
  for (let i = 0; i < 22; i += 1) for (const s of [-1, 1]) f.block('brass', [0.14, 0.05, 0.34], [-3.05 + i * 0.29, 0.57, s * 2.35], { r: 0.01, tint: '#d8ad55' });
  for (let i = 0; i < 14; i += 1) for (const s of [-1, 1]) f.block('brass', [0.34, 0.05, 0.14], [s * 3.15, 0.57, -1.9 + i * 0.29], { r: 0.01, tint: '#d8ad55' });
  f.block('aluminium', [5.2, 0.42, 3.8], [0, 0.72, 0], { tint: '#c6ccd3', r: 0.12 });
  f.block('copper', [3.6, 0.5, 2.6], [0, 1.1, 0], { r: 0.08 });
  for (const x of [-1.2, -0.4, 0.4, 1.2]) {
    f.tube('copper', [[x, 1.2, 1.1], [x * 1.4, 1.5, 1.2], [x * 1.75, 2.4, 0.9], [x * 1.75, tall + 0.9, 0.7]], 0.19, { steps: 30 });
    f.tube('copper', [[x, 1.2, -1.1], [x * 1.4, 1.5, -1.2], [x * 1.75, 2.4, -0.9], [x * 1.75, tall + 0.9, -0.7]], 0.19, { steps: 30 });
    for (const z of [-0.7, 0.7]) f.ball('copper', 0.2, [x * 1.75, tall + 0.9, z]);
  }
  for (let y = 2.3; y < tall + 0.5; y += 0.19) f.block('aluminium', [5.6, 0.05, 2.5], [0, y, 0], { tint: '#aeb6bf', r: 0.02 });
  f.block('aluminium', [5.7, 0.12, 2.6], [0, tall + 0.6, 0], { tint: '#8b95a1', r: 0.05 });
  // spring screws at the corners of the socket
  for (const x of [-3.3, 3.3]) for (const z of [-2.5, 2.5]) {
    f.rod('steel', 0.3, 0.5, [x, 0.7, z], { sides: 6 });
    f.rod('brass', 0.2, 0.7, [x, 0.8, z]);
  }
}

export function fanFrame(f: Forge, r: number) {
  const s = new THREE.Shape();
  const k = r + 0.12;
  s.moveTo(-k, -k).lineTo(k, -k).lineTo(k, k).lineTo(-k, k).closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, r, 0, Math.PI * 2, true);
  s.holes.push(hole);
  f.cut('plastic', s, 0.7, [0, 0, 0], { bevel: 0.04, tint: '#20262f' });
  for (const a of [0.785, 2.356, 3.927, 5.498]) f.rod('steel', 0.12, 0.06, [k * 1.3 * Math.cos(a), k * 1.3 * Math.sin(a), 0.72], { rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i += 1) f.block('plastic', [0.14, r, 0.08], [Math.cos(i * 1.571 + 0.4) * r * 0.5, Math.sin(i * 1.571 + 0.4) * r * 0.5, 0.06], { rot: [0, 0, i * 1.571 + 0.4 - 1.571], tint: '#20262f' });
}
export function blades(f: Forge, r: number) {
  f.rod('blackSteel', r * 0.3, 0.42, [0, 0, 0], { rot: [Math.PI / 2, 0, 0] });
  f.rod('brass', r * 0.17, 0.03, [0, 0, 0.22], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 9; k += 1) {
    const s = new THREE.Shape();
    s.moveTo(r * 0.26, -0.08);
    s.quadraticCurveTo(r * 0.7, -r * 0.26, r * 0.95, -r * 0.1);
    s.lineTo(r * 0.93, r * 0.26);
    s.quadraticCurveTo(r * 0.6, r * 0.1, r * 0.26, 0.14);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 8 });
    g.rotateX(0.42);
    f.add('plastic', g, { rot: [0, 0, (k / 9) * Math.PI * 2], tint: '#8b95a5' });
    g.dispose();
  }
}
