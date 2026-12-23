import * as THREE from 'three';
import { Forged, lamp, printed, type Forge } from '../../../../platform/exhibits/forge.tsx';
import type { Skin } from './Hall.tsx';

/** What a real cabinet door and a real operator's desk carry. Cast once, nothing here is worked with. */

/** Half the width of a tape drive, and of one set of fittings. */
const TAPE = 2.4;
const DOOR = 0.6;
const FACE_Z = 1.0;

/** One narrow door beside a joint: air slots, a name plate, two lamps, a handle and its hinges. */
function door(f: Forge, x: number, side: 1 | -1, n: number, skin: Skin) {
  const metal = skin === 'byte' ? 'brass' : 'steel';
  const z = FACE_Z;
  f.block('blackSteel', [1.06, 1.46, 0.05], [x, 8.15, z + 0.01], { r: 0.03 });
  for (let i = 0; i < 8; i += 1) f.block(metal, [0.9, 0.05, 0.1], [x, 7.57 + i * 0.165, z + 0.05], { rot: [0.6, 0, 0], r: 0.015 });
  f.block(metal, [0.94, 0.3, 0.04], [x, 7.06, z + 0.02], { r: 0.02 }).block('ceramic', [0.84, 0.2, 0.03], [x, 7.06, z + 0.045], { tint: '#d8ceb0', r: 0.01 });
  for (let i = 0; i < 4 + (n % 3); i += 1) f.block('rubber', [0.07, 0.1, 0.01], [x - 0.3 + i * 0.11, 7.06, z + 0.064], { tint: '#23211c', r: 0.004 });
  [-0.24, 0.24].forEach((dx, i) => {
    f.rod(metal, 0.13, 0.08, [x + dx, 6.58, z + 0.04], { rot: [Math.PI / 2, 0, 0] });
    f.ball(lamp(i ? '#7be39b' : (n % 2 ? '#ffb45a' : '#5d3b20'), i ? 0.9 : n % 2 ? 1.2 : 0.6), 0.085, [x + dx, 6.58, z + 0.08]);
  });
  // the handle on the side away from the joint, hinges at the joint
  f.block('blackSteel', [0.3, 1.0, 0.04], [x + side * 0.32, 5.6, z + 0.02], { r: 0.03 }).rod(metal, 0.055, 0.74, [x + side * 0.32, 5.6, z + 0.2]);
  for (const y of [5.28, 5.92]) f.block(metal, [0.09, 0.09, 0.18], [x + side * 0.32, y, z + 0.11], { r: 0.02 });
  for (const y of [4.7, 6.9, 8.75]) f.rod(metal, 0.065, 0.36, [x - side * 0.6, y, z + 0.06]);
  // a socket panel at the foot
  f.block('blackSteel', [1.06, 0.62, 0.05], [x, 4.42, z + 0.01], { r: 0.03 });
  for (let i = 0; i < 8; i += 1) f.ring(metal, 0.075, 0.02, [x - 0.36 + (i % 4) * 0.24, 4.55 - Math.floor(i / 4) * 0.26, z + 0.045], { rot: [Math.PI / 2, 0, 0], sides: 16 });
}

export function DoorFittings({ skin, seams, tapes }: { skin: Skin; seams: readonly number[]; tapes: readonly number[] }) {
  const doors = seams.flatMap((s) => ([1, -1] as const).map((side) => ({ x: s + side * 0.82, side }))).filter(({ x }) => tapes.every((t) => Math.abs(t - x) > TAPE + DOOR));
  return <Forged name={`hall-doors:${skin}:${doors.map((d) => d.x).join()}`} make={(f) => doors.forEach((d, i) => door(f, d.x, d.side, i, skin))} />;
}

let sheet: THREE.MeshStandardMaterial | null = null;
/** The operator's log: ruled lines filled in by hand, and the ring a cup has left. */
const log = () => (sheet ??= new THREE.MeshStandardMaterial({
  roughness: 0.9,
  map: printed(360, 480, (c, w, h) => {
    c.fillStyle = '#cfc5a6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#7e3f2c';
    c.fillRect(28, 34, 190, 14);
    c.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      const y = 92 + i * 31;
      c.strokeStyle = 'rgba(60,84,96,.45)';
      c.beginPath();
      c.moveTo(24, y);
      c.lineTo(w - 24, y);
      c.stroke();
      if (i > 8) continue;
      c.strokeStyle = '#2b3b52';
      c.beginPath();
      const len = 120 + ((i * 71) % 170);
      for (let x = 0; x < len; x += 5) c.lineTo(30 + x, y - 7 + Math.sin(x * 0.55 + i) * 5 * Math.sin(x * 0.13 + i * 2));
      c.stroke();
    }
    c.strokeStyle = 'rgba(96,58,28,.35)';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(w - 92, h - 96, 58, 0.3, 5.9);
    c.stroke();
  }),
}));

function things(f: Forge) {
  // +y is up out of the desk, +z runs down to the player
  f.block('walnut', [1.36, 0.07, 1.86], [0, 0.05, -0.5], { rot: [0, 0.1, 0], tint: '#8a6546', r: 0.03 });
  const paper = new THREE.PlaneGeometry(1.2, 1.6);
  paper.rotateX(-Math.PI / 2);
  f.add(log(), paper, { at: [0, 0.094, -0.44], rot: [0, 0.1, 0] });
  paper.dispose();
  f.block('steel', [0.52, 0.08, 0.2], [-0.09, 0.13, -1.3], { rot: [0, 0.1, 0] });
  f.rod('beech', 0.035, 0.95, [0.42, 0.14, -0.2], { rot: [Math.PI / 2, 0, 0.5], tint: '#d39a2e', sides: 6 });
  // a cup that keeps to a wedge, so it stands level
  f.turned('ceramic', [[0, 0.02], [0.24, 0.02], [0.27, 0.5], [0.235, 0.5], [0.21, 0.08]], [0.1, 0.12, 1.02], { rot: [-0.7, 0, 0], tint: '#d9d2bd' }).rod('ceramic', 0.23, 0.02, [0.1, 0.42, 0.77], { rot: [-0.7, 0, 0], tint: '#3a2114' });
  f.block('walnut', [0.72, 0.3, 0.62], [0.1, 0.0, 1.12], { rot: [-0.35, 0, 0], tint: '#6d4f38', r: 0.04 });
}
export const DeskThings = () => <Forged name="hall-desk-things" make={things} />;
