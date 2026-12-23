import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, lamp, printed, type Forge } from '../../../../platform/exhibits/forge.tsx';

/** What stands around the machines of the printing house. Nothing here can be touched, and it is all cast once. */
const FLOOR = -1.7;
const spokes = (n: number) => Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);

/** A bench with ink tins, a roller on its slab, reams of paper and a lamp over it. */
function inkBench(f: Forge) {
  const top = 1.55;
  f.block('walnut', [4.3, 0.24, 2.4], [0, top, 0], { tint: '#8a6546', r: 0.05 }).block('walnut', [3.9, 0.14, 2], [0, -0.7, 0], { tint: '#6d4f38' });
  for (const x of [-1.85, 1.85]) for (const z of [-0.95, 0.95]) f.block('iron', [0.2, top - FLOOR, 0.2], [x, (top + FLOOR) / 2, z], { tint: '#4b4f50' });
  f.block('iron', [3.7, 0.1, 0.1], [0, 0.6, 0.95], { tint: '#4b4f50' });
  // drawers under the top
  for (const x of [-0.95, 0.95]) f.block('walnut', [1.75, 0.5, 0.1], [x, top - 0.4, 1.16], { tint: '#9a7350' }).block('brass', [0.46, 0.1, 0.1], [x, top - 0.4, 1.25]);
  const tin = (x: number, z: number, y: number, tint: string, open = false) => {
    f.rod('steel', 0.3, 0.52, [x, y + 0.26, z]).rod('paper', 0.305, 0.3, [x, y + 0.25, z], { tint });
    if (open) f.rod('ceramic', 0.26, 0.03, [x, y + 0.52, z], { tint });
    else f.rod('steel', 0.32, 0.07, [x, y + 0.55, z]).rod('steel', 0.2, 0.03, [x, y + 0.6, z]);
  };
  const y = top + 0.12;
  tin(-1.75, -0.65, y, '#b23a2c');
  tin(-1.08, -0.7, y, '#2c5d86');
  tin(-1.42, -0.68, y + 0.6, '#d3a02f');
  tin(-0.42, -0.6, y, '#23282b', true);
  // the slab, with the ink rolled out on it and the roller left lying
  f.block('ceramic', [1.5, 0.09, 1.1], [-1.1, y + 0.04, 0.45], { tint: '#d9d5c8', r: 0.02 }).block('ceramic', [1.05, 0.02, 0.62], [-1.05, y + 0.095, 0.42], { tint: '#a5352a', r: 0.01 });
  f.rod('rubber', 0.15, 0.8, [-0.98, y + 0.25, 0.42], { rot: [0, 0, Math.PI / 2], tint: '#7a2b22' }).rod('beech', 0.06, 0.62, [-0.42, y + 0.27, 0.78], { rot: [Math.PI / 2, 0, -0.6] });
  // reams, not quite square on each other
  for (let i = 0; i < 6; i += 1) f.block('paper', [1.45, 0.17, 1.05], [1.05 + ((i * 7) % 3) * 0.03, y + 0.09 + i * 0.18, -0.35], { rot: [0, ((i * 5) % 4) * 0.03 - 0.05, 0], tint: i % 3 === 1 ? '#a3977a' : '#bdb196', r: 0.012 });
  f.block('brass', [1.0, 0.07, 0.24], [0.95, y + 0.05, 0.72], { rot: [0, 0.18, 0] }).block('brass', [0.07, 0.2, 0.24], [0.48, y + 0.12, 0.8], { rot: [0, 0.18, 0] });
  // lower shelf: more paper, and rags
  for (let i = 0; i < 4; i += 1) f.block('paper', [1.5, 0.2, 1.1], [-0.9, -0.52 + i * 0.21, 0], { rot: [0, (i % 2) * 0.05, 0], tint: '#a89c80', r: 0.012 });
  f.turned('steel', [[0, 0.05], [0.42, 0.02], [0.5, 0.75], [0.46, 0.75], [0.38, 0.1]], [1.05, -0.63, 0.1]);
  // the lamp hangs from the ceiling on its own cord
  f.rod('rubber', 0.025, 6, [0.1, 8.1, 0.4]).turned('enamel', [[0.1, 0.42], [0.16, 0.36], [0.72, 0], [0.7, -0.02], [0.13, 0.3]], [0.1, 4.85, 0.4], { tint: '#2f5a4c' });
  f.ball(lamp('#ffdca3', 1.7), 0.17, [0.1, 4.95, 0.4]);
}

/** A cylinder press with its flywheel, standing idle. */
function flyPress(f: Forge) {
  const iron = { tint: '#4d5f5a' };
  for (const z of [-0.95, 0.95]) {
    f.block('iron', [3.4, 0.34, 0.24], [0, FLOOR + 0.17, z], iron).block('iron', [0.36, 3.3, 0.24], [-1.2, 0.1, z], iron).block('iron', [0.36, 3.3, 0.24], [1.2, 0.1, z], iron);
    f.block('iron', [3.2, 0.36, 0.26], [0, 1.72, z], iron).block('brass', [3.0, 0.07, 0.05], [0, 1.72, z + 0.15]);
    f.rod('brass', 0.24, 0.34, [0, 2.55, z], { rot: [Math.PI / 2, 0, 0] }).block('iron', [0.8, 1.0, 0.22], [0, 2.3, z], iron);
  }
  f.rod('steel', 0.62, 1.6, [0, 2.55, 0], { rot: [Math.PI / 2, 0, 0] }).rod('rubber', 0.26, 1.6, [0.86, 2.95, 0], { rot: [Math.PI / 2, 0, 0], tint: '#8d2f25' }).rod('rubber', 0.2, 1.6, [-0.8, 3.0, 0], { rot: [Math.PI / 2, 0, 0], tint: '#8d2f25' });
  // the bed that runs under it, with a forme locked up in it
  f.block('steel', [3.6, 0.16, 1.5], [0.2, 1.98, 0]).block('blackSteel', [1.5, 0.12, 1.2], [1.1, 2.1, 0]);
  for (let i = 0; i < 6; i += 1) f.block('ceramic', [0.17, 0.1, 1.0 - ((i * 3) % 4) * 0.14], [0.55 + i * 0.22, 2.2, 0], { tint: '#b9b2a0', r: 0.02 });
  // flywheel in front
  const [x, y, z] = [-0.1, 1.1, 1.45];
  f.ring('iron', 1.42, 0.13, [x, y, z], { rot: [Math.PI / 2, 0, 0], tint: '#8d3327' }).rod('brass', 0.22, 0.36, [x, y, z], { rot: [Math.PI / 2, 0, 0] }).rod('steel', 0.1, 1.1, [x, y, z - 0.4], { rot: [Math.PI / 2, 0, 0] });
  for (const a of spokes(6)) f.block('iron', [0.14, 1.25, 0.1], [x + Math.sin(a) * 0.76, y + Math.cos(a) * 0.76, z], { rot: [0, 0, -a], tint: '#8d3327' });
  f.rod('beech', 0.09, 0.5, [x + 1.0, y + 1.0, z + 0.3], { rot: [Math.PI / 2, 0, 0] });
  // finished sheets on the delivery board
  f.block('walnut', [1.7, 0.1, 1.5], [-2.35, 1.55, 0], { tint: '#8a6546' });
  for (let i = 0; i < 5; i += 1) f.block('paper', [1.25, 0.05, 1.1], [-2.35 + (i % 2) * 0.05, 1.64 + i * 0.055, 0], { rot: [0, (i % 3) * 0.04 - 0.04, 0], tint: '#bdb196', r: 0.01 });
}

/** Two type cabinets with a sloping case on top, one drawer left open. */
function caseStand(f: Forge) {
  f.block('walnut', [4, 2.9, 1.9], [0, -0.25, 0], { tint: '#5d432f', r: 0.05 });
  for (let i = 0; i < 6; i += 1)
    for (const x of [-0.98, 0.98]) {
      const out = i === 3 && x > 0 ? 0.75 : 0;
      f.block('walnut', [1.8, 0.38, 0.12 + out], [x, -1.4 + i * 0.45, 0.98 + out / 2], { tint: '#96704f', r: 0.02 }).block('brass', [0.5, 0.09, 0.08], [x, -1.4 + i * 0.45, 1.08 + out]);
      if (out) for (let k = 0; k < 8; k += 1) f.block('ceramic', [0.16, 0.14, 0.4], [x - 0.7 + k * 0.2, -1.17 + i * 0.45, 1.35], { tint: k % 3 ? '#c2b697' : '#8d3327', r: 0.02 });
    }
  f.block('walnut', [4, 0.14, 2.1], [0, 1.85, 0.05], { rot: [0.42, 0, 0], tint: '#8a6546' });
  for (let r = 0; r < 4; r += 1)
    for (let k = 0; k < 9; k += 1) {
      const z = -0.72 + r * 0.47;
      f.block('ceramic', [0.34, 0.13, 0.36], [-1.68 + k * 0.42, 1.95 - z * 0.42, z + 0.09], { rot: [0.42, 0, 0], tint: ['#b8ac8d', '#a69b80', '#c6bb9d', '#8f3a2d', '#33566f'][(k * 5 + r * 3) % 11 > 4 ? (k + r) % 3 : (k + r) % 5], r: 0.03 });
    }
  // the ladder against the wall of drawers
  for (const x of [-3.1, -2.2]) f.block('beech', [0.12, 10.5, 0.14], [x, 3.2, -0.6], { rot: [-0.1, 0, 0], tint: '#a98457' });
  for (let i = 0; i < 9; i += 1) f.rod('beech', 0.06, 0.9, [-2.65, -0.9 + i * 1.05, -0.2 - i * 0.105], { rot: [0, 0, Math.PI / 2], tint: '#a98457' });
}

/** Steam and water along the tiled wall, a gauge, and the shaft that used to drive the machines. */
function pipes(f: Forge) {
  const z = -2.05;
  f.tube('copper', [[-4.6, FLOOR, z], [-4.6, 5.6, z], [-4.3, 6.2, z], [4.4, 6.2, z]], 0.13, { steps: 60, tension: 0.12 }).tube('iron', [[-4.1, FLOOR, z], [-4.1, 4.8, z], [-3.8, 5.4, z], [4.4, 5.4, z]], 0.09, { steps: 60, tension: 0.12, tint: '#7b8483' });
  for (const y of [0.4, 2.8]) f.block('iron', [0.95, 0.12, 0.16], [-4.35, y, z - 0.06]);
  f.rod('brass', 0.6, 0.16, [-2.3, 7.1, z + 0.1], { rot: [Math.PI / 2, 0, 0] }).rod('ceramic', 0.5, 0.05, [-2.3, 7.1, z + 0.2], { rot: [Math.PI / 2, 0, 0], tint: '#ece6d2' }).block('ceramic', [0.05, 0.4, 0.03], [-2.18, 7.24, z + 0.25], { rot: [0, 0, -0.7], tint: '#a5352a' }).rod('brass', 0.08, 0.6, [-2.3, 6.5, z + 0.06]);
  for (let i = 0; i < 9; i += 1) { const a = -2.3 + i * 0.575; f.block('ceramic', [0.03, 0.1, 0.02], [-2.3 + Math.sin(a) * 0.41, 7.1 + Math.cos(a) * 0.41, z + 0.235], { rot: [0, 0, -a], tint: '#1f2422' }); }
  // the red hand wheel
  f.ring('iron', 0.42, 0.06, [-4.6, 3.9, z + 0.32], { rot: [Math.PI / 2, 0, 0], tint: '#a5352a' });
  for (const a of spokes(4)) f.block('iron', [0.05, 0.4, 0.05], [-4.6 + Math.sin(a) * 0.2, 3.9 + Math.cos(a) * 0.2, z + 0.32], { rot: [0, 0, -a], tint: '#a5352a' });
}

/* ---------------- the prints ---------------- */

const [INK, RED, BLUE, OCHRE] = ['#262019', '#a5352a', '#24506f', '#c58f25'];
const SMILE = ['........', '.##..##.', '.##..##.', '........', '#......#', '##....##', '.######.', '..####..'];
type Art = (c: CanvasRenderingContext2D, w: number, h: number) => void;
const face = (c: CanvasRenderingContext2D, px: number, color: string, weight = 700) => {
  c.font = `${weight} ${px}px "JetBrains Mono Variable", Menlo, monospace`;
  c.fillStyle = color;
};
const ARTS: readonly Art[] = [
  (c, w, h) => {
    face(c, 250, RED);
    c.textAlign = 'center';
    c.fillText('{ }', w / 2, h * 0.58);
    c.fillStyle = INK;
    c.fillRect(w * 0.12, h * 0.78, w * 0.76, 10);
    c.fillRect(w * 0.12, h * 0.83, w * 0.5, 10);
  },
  (c, w, h) => {
    face(c, 27, INK, 600);
    ['int main() {', '  int i = 0;', '  while (i < 8) {', '    out(i * i);', '    i = i + 1;', '  }', '  return 0;', '}'].forEach((l, i) => {
      c.fillStyle = /while|return|int/.test(l) ? BLUE : INK;
      c.fillText(l, w * 0.08, h * 0.2 + i * 54);
    });
    c.fillStyle = RED;
    c.fillRect(w * 0.08, h * 0.08, 90, 16);
  },
  (c, w) => {
    const s = (w * 0.8) / 8;
    SMILE.forEach((row, y) => [...row].forEach((v, x) => {
      c.fillStyle = v === '#' ? BLUE : 'rgba(36,80,111,.14)';
      c.fillRect(w * 0.1 + x * s, 90 + y * s, s - 4, s - 4);
    }));
    face(c, 30, INK);
    c.fillText('8 x 8', w * 0.1, 90 + 8 * s + 60);
  },
  (c, w, h) => {
    c.strokeStyle = INK;
    c.lineWidth = 7;
    const dots: [number, number, string, string][] = [[0.5, 0.2, '+', RED], [0.27, 0.46, 'a', INK], [0.72, 0.46, '×', RED], [0.55, 0.73, 'b', INK], [0.88, 0.73, 'c', INK]];
    for (const [a, b] of [[0, 1], [0, 2], [2, 3], [2, 4]]) { c.beginPath(); c.moveTo(dots[a][0] * w, dots[a][1] * h); c.lineTo(dots[b][0] * w, dots[b][1] * h); c.stroke(); }
    c.textAlign = 'center';
    for (const [x, y, t, color] of dots) { c.fillStyle = color; c.beginPath(); c.arc(x * w, y * h, 42, 0, 7); c.fill(); face(c, 46, '#efe5cb'); c.fillText(t, x * w, y * h + 16); }
  },
  (c, w, h) => {
    face(c, 74, INK);
    ['abcdef', 'ghijkl', '012345', '+-*/=;'].forEach((l, i) => { c.fillStyle = i === 3 ? RED : i === 2 ? BLUE : INK; c.fillText(l, w * 0.1, h * 0.24 + i * 116); });
  },
  (c, w, h) => {
    [BLUE, OCHRE, RED].forEach((color, i) => { c.fillStyle = color; c.fillRect(w * (0.12 + i * 0.09), h * (0.62 - i * 0.2), w * 0.58, h * 0.17); });
    c.fillStyle = INK;
    c.fillRect(w * 0.1, h * 0.83, w * 0.8, 14);
  },
];
let prints: THREE.MeshStandardMaterial[] | null = null;
const proofs = () => (prints ??= ARTS.map((art, i) => new THREE.MeshStandardMaterial({
  roughness: 0.86,
  // they hang behind the work: never brighter than what is being worked on
  color: '#b3aa9a',
  map: printed(400, 560, (c, w, h) => {
    c.fillStyle = ['#d9ccab', '#e2d7ba', '#d5c7a3'][i % 3];
    c.fillRect(0, 0, w, h);
    c.save();
    art(c, w, h);
    c.restore();
    // a thumb mark, a fold, uneven inking
    c.globalAlpha = 0.07;
    c.fillStyle = '#3a2a18';
    c.fillRect(0, h * (0.4 + (i % 3) * 0.1), w, 3);
    c.beginPath();
    c.ellipse(w * 0.86, h * 0.93, 30, 40, 0.4, 0, 7);
    c.fill();
    c.globalAlpha = 1;
  }),
})));
const sheet = new THREE.PlaneGeometry(1.43, 2.0);

/** Fresh proofs pegged to the lines, each a little askew. */
export function Proofs({ at }: { at: readonly (readonly [number, number, number])[] }) {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const lots = useMemo(() => ARTS.map((_, k) => at.map((p, i) => [p, i] as const).filter(([, i]) => (i * 5 + Math.floor(i / 7)) % ARTS.length === k)), [at]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    lots.forEach((lot, k) => {
      const mesh = refs.current[k];
      if (!mesh) return;
      lot.forEach(([p, i], n) => mesh.setMatrixAt(n, m.compose(v.set(p[0], p[1], p[2]), q.setFromEuler(e.set(0.03, 0, (((i * 13) % 7) - 3) * 0.012)), one)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [lots]);
  return lots.map((lot, k) => (lot.length ? <instancedMesh key={`${k}:${lot.length}`} ref={(r) => void (refs.current[k] = r)} args={[sheet, proofs()[k], lot.length]} castShadow receiveShadow raycast={() => undefined} /> : null));
}

export type Wall = 'cases' | 'tiles' | 'plaster';
const RIGHT = { cases: ['shop-cases', caseStand], tiles: ['shop-press', flyPress], plaster: ['shop-press', flyPress] } as const;

/** One place's share of the room, to the left and to the right of its machine. */
export function Dressing({ wall }: { wall: Wall }) {
  const [name, make] = RIGHT[wall];
  return (
    <group>
      <group position={[-6.7, 0, 0.7]} rotation={[0, 0.22, 0]}>
        <Forged name="shop-ink" make={inkBench} />
      </group>
      <group position={[6.9, 0, 0.5]} rotation={[0, -0.24, 0]}>
        <Forged name={name} make={make} />
      </group>
      {wall === 'tiles' ? <group position={[-5.2, 0, 0]}><Forged name="shop-pipes" make={pipes} /></group> : null}
    </group>
  );
}
