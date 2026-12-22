import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, lamp, type Forge } from '../../../platform/exhibits/forge.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { rng } from '../../../platform/three/textures.ts';
import { CASE, PLACES } from './layout.ts';

/** One tile of the board, in scene units. Two of them make the distance between two places. */
const TILE = 20;
const PX = 2048;

/** Draws the board three times: its colour, what is metal, and what stands up. */
function printBoard() {
  const canvas = (size: number) => {
    const el = document.createElement('canvas');
    el.width = el.height = size;
    const c = el.getContext('2d')!;
    c.scale(size / PX, size / PX);
    return [el, c] as const;
  };
  const [colour, c] = canvas(PX), [metal, m] = canvas(PX / 2), [height, h] = canvas(PX / 2);
  const all = [c, m, h];
  const r = rng(4021);
  c.fillStyle = '#0d3529';
  m.fillStyle = 'rgb(0,118,0)';
  h.fillStyle = '#404040';
  for (const x of all) x.fillRect(0, 0, PX, PX);
  // copper under the green lacquer
  for (let i = 0; i < 26; i += 1) {
    const x = r() * PX, y = r() * PX, w = 120 + r() * 420, d = 90 + r() * 300;
    for (const dx of [0, -PX]) for (const dy of [0, -PX]) {
      c.fillStyle = r() > 0.5 ? 'rgba(24,84,64,0.5)' : 'rgba(6,34,27,0.55)';
      c.fillRect(x + dx, y + dy, w, d);
      h.fillStyle = 'rgba(120,120,120,0.35)';
      h.fillRect(x + dx, y + dy, w, d);
    }
  }
  /** The same stroke in all three sheets, repeated over the edges so that tiles meet. */
  const stroke = (points: readonly (readonly [number, number])[], width: number, tint: string, up: string) => {
    for (const dx of [0, -PX, PX]) for (const dy of [0, -PX, PX]) for (const [x, style, w] of [[c, tint, width], [h, up, width + 2]] as const) {
      x.strokeStyle = style;
      x.lineWidth = w;
      x.lineJoin = 'round';
      x.beginPath();
      points.forEach(([px, py], i) => (i ? x.lineTo(px + dx, py + dy) : x.moveTo(px + dx, py + dy)));
      x.stroke();
    }
  };
  const via = (x: number, y: number, size: number) => {
    for (const k of all) {
      k.fillStyle = k === c ? '#c39a45' : k === m ? 'rgb(0,70,255)' : '#b0b0b0';
      k.beginPath();
      k.arc(x, y, size, 0, 7);
      k.fill();
      k.fillStyle = k === c ? '#04120d' : k === m ? 'rgb(0,230,0)' : '#000';
      k.beginPath();
      k.arc(x, y, size * 0.48, 0, 7);
      k.fill();
    }
  };
  for (let i = 0; i < 74; i += 1) {
    const n = 2 + Math.floor(r() * 7), gap = 13, w = r() > 0.8 ? 8 : 5;
    const x = r() * PX, y = r() * PX, a = 160 + r() * 620, jog = 40 + r() * 160, b = 80 + r() * 420, along = r() > 0.42, s = r() > 0.5 ? 1 : -1;
    const tint = r() > 0.4 ? 'rgba(44,126,98,0.95)' : 'rgba(30,96,74,0.95)';
    for (let k = 0; k < n; k += 1) {
      const o = k * gap, p = [[0, o], [a - s * o * 0.41, o], [a + jog - s * o * 0.41, o + s * jog], [a + jog + b, o + s * jog]].map(([u, v]) => (along ? ([x + u, y + v] as const) : ([x + v, y + u] as const)));
      stroke(p, w, tint, '#8c8c8c');
      const end = p[3];
      if (r() > 0.35) via(((end[0] % PX) + PX) % PX, ((end[1] % PX) + PX) % PX, 8);
      if (r() > 0.6) via(((p[0][0] % PX) + PX) % PX, ((p[0][1] % PX) + PX) % PX, 8);
    }
  }
  // stitching holes on a grid, as real ground planes have
  for (let y = 40; y < PX; y += 128) for (let x = 40; x < PX; x += 128) if (r() > 0.45) via(x + r() * 8, y + r() * 8, 6);
  // solder pads in pairs and rows
  const pad = (x: number, y: number, w: number, d: number) => {
    for (const k of all) {
      k.fillStyle = k === c ? '#c9c4b4' : k === m ? 'rgb(0,84,255)' : '#d8d8d8';
      k.fillRect(x, y, w, d);
    }
  };
  c.font = '600 26px ui-monospace, Menlo, monospace';
  for (let i = 0; i < 84; i += 1) {
    const x = 40 + r() * (PX - 260), y = 50 + r() * (PX - 140);
    c.strokeStyle = c.fillStyle = 'rgba(232,240,232,0.82)';
    c.lineWidth = 3;
    if (r() > 0.3) {
      c.strokeRect(x - 10, y - 10, 78, 44);
      c.fillText(`${'CRL'[Math.floor(r() * 3)]}${Math.floor(10 + r() * 480)}`, x - 8, y - 18);
      pad(x, y, 18, 24);
      pad(x + 40, y, 18, 24);
    } else {
      c.strokeRect(x - 12, y + 26, 200, 74);
      c.fillText(`U${Math.floor(1 + r() * 90)}`, x - 8, y - 6);
      c.beginPath();
      c.arc(x + 4, y + 86, 6, 0, 7);
      c.fill();
      for (let k = 0; k < 8; k += 1) {
        pad(x + k * 23, y, 11, 24);
        pad(x + k * 23, y + 104, 11, 24);
      }
    }
  }
  const map = new THREE.CanvasTexture(colour), orm = new THREE.CanvasTexture(metal), bump = new THREE.CanvasTexture(height);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, orm, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set((CASE.x1 - CASE.x0) / TILE, (CASE.front - CASE.back) / TILE);
    t.anisotropy = 8;
  }
  const board = new THREE.MeshStandardMaterial({ map, metalnessMap: orm, roughnessMap: orm, metalness: 1, roughness: 1, bumpMap: bump, bumpScale: 2.2, envMapIntensity: 0.9 });
  return { map, orm, bump, board };
}

/** Rectangles around each place that stay free for the machines standing there. */
const FREE: readonly (readonly [number, number, number, number])[] = [
  [-13, -10, 15, 10], [27, -9, 54, 10], [67, -9, 94, 10], [107, -9, 134, 10],
];
const free = (x: number, z: number) => FREE.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);

/** Hundreds of small parts, each soldered on: chip capacitors, resistors, joints, and tin cans. */
function SmallParts() {
  const body = useRef<THREE.InstancedMesh>(null), ends = useRef<THREE.InstancedMesh>(null), joints = useRef<THREE.InstancedMesh>(null), cans = useRef<THREE.InstancedMesh>(null), tops = useRef<THREE.InstancedMesh>(null);
  const g = useParts(() => {
    const dome = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.72, 1);
    return {
      body: new THREE.BoxGeometry(0.62, 0.42, 0.44),
      ends: new THREE.BoxGeometry(1, 0.46, 0.48),
      dome,
      can: new THREE.LatheGeometry([[0, 0], [0.62, 0], [0.62, 0.12], [0.56, 0.17], [0.62, 0.23], [0.62, 1.72], [0.54, 1.8]].map(([x, y]) => new THREE.Vector2(x, y)), 30),
      top: new THREE.CircleGeometry(0.55, 30).rotateX(-Math.PI / 2) as THREE.BufferGeometry,
    };
  });
  const list = useMemo(() => {
    const r = rng(77), chips: { x: number; z: number; turn: boolean; s: number; tint: string }[] = [], dots: [number, number, number][] = [], tins: [number, number, number][] = [];
    for (let i = 0; i < 230; i += 1) {
      const x = CASE.x0 + r() * (CASE.x1 - CASE.x0), z = -16 + r() * 30, turn = r() > 0.5, n = 1 + Math.floor(r() * 5), tint = r() > 0.42 ? '#b58a58' : '#15171b';
      for (let k = 0; k < n; k += 1) {
        const px = x + (turn ? k * 0.8 : 0), pz = z + (turn ? 0 : k * 0.8);
        if (!free(px, pz)) chips.push({ x: px, z: pz, turn, s: 0.8, tint });
      }
    }
    for (let i = 0; i < 95; i += 1) {
      const x = CASE.x0 + r() * (CASE.x1 - CASE.x0), z = -15 + r() * 28, n = 4 + Math.floor(r() * 10);
      for (let k = 0; k < n; k += 1) if (!free(x + k * 0.5, z)) dots.push([x + k * 0.5, z, 0.16], [x + k * 0.5, z + 0.5, 0.16]);
    }
    for (let i = 0; i < 46; i += 1) {
      const x = CASE.x0 + r() * (CASE.x1 - CASE.x0), z = -15.5 + r() * 9;
      for (let k = 0; k < 1 + Math.floor(r() * 4); k += 1) if (!free(x + k * 1.5, z)) tins.push([x + k * 1.5, z, 0.85 + r() * 0.5]);
    }
    return { chips, dots, tins };
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    list.chips.forEach((k, i) => {
      q.setFromAxisAngle(up, k.turn ? Math.PI / 2 : 0);
      m.compose(p.set(k.x, 0.19, k.z), q, s.setScalar(k.s));
      body.current!.setMatrixAt(i, m);
      body.current!.setColorAt(i, c.set(k.tint));
      ends.current!.setMatrixAt(i, m.compose(p.set(k.x, 0.18, k.z), q, s.setScalar(k.s * 0.94)));
    });
    q.identity();
    list.dots.forEach(([x, z, r], i) => joints.current!.setMatrixAt(i, m.compose(p.set(x, 0.01, z), q, s.setScalar(r))));
    list.tins.forEach(([x, z, k], i) => {
      cans.current!.setMatrixAt(i, m.compose(p.set(x, 0, z), q, s.set(1, k, 1)));
      tops.current!.setMatrixAt(i, m.compose(p.set(x, 1.8 * k + 0.004, z), q, s.setScalar(1)));
    });
    for (const x of [body, ends, joints, cans, tops]) x.current!.instanceMatrix.needsUpdate = true;
  }, [list]);
  return (
    <>
      <instancedMesh ref={ends} args={[g.ends, material('steel', '#c9ccd0'), list.chips.length]} frustumCulled={false} castShadow receiveShadow />
      <instancedMesh ref={body} args={[g.body, undefined, list.chips.length]} frustumCulled={false} castShadow scale={[1, 1.12, 1]}>
        <meshStandardMaterial roughness={0.62} />
      </instancedMesh>
      <instancedMesh ref={joints} args={[g.dome, material('steel', '#d5d8dc'), list.dots.length]} frustumCulled={false} receiveShadow />
      <instancedMesh ref={cans} args={[g.can, material('plastic', '#1c2836'), list.tins.length]} frustumCulled={false} castShadow receiveShadow />
      <instancedMesh ref={tops} args={[g.top, material('aluminium', '#cfd4da'), list.tins.length]} frustumCulled={false} receiveShadow />
    </>
  );
}

/** A long finned block that cools the power stages. */
function fins(f: Forge, x: number, z: number, w: number, h: number) {
  f.block('blackSteel', [w, 0.4, 2.2], [x, 0.3, z], { tint: '#262b33', r: 0.05 });
  const n = Math.round(w / 0.42);
  for (let i = 0; i < n; i += 1) f.block('blackSteel', [0.14, h, 2.1], [x - w / 2 + ((i + 0.5) * w) / n, 0.45 + h / 2, z], { tint: i % 9 === 4 ? '#39424e' : '#2a3039', r: 0.02 });
}
function chokes(f: Forge, x: number, z: number, n: number) {
  for (let i = 0; i < n; i += 1) {
    f.block('iron', [1.25, 1.0, 1.25], [x + i * 1.55, 0.52, z], { tint: '#565c64', r: 0.12 });
    f.block('iron', [1.02, 0.06, 1.02], [x + i * 1.55, 1.03, z], { tint: '#6b727b', r: 0.03 });
  }
}
/** The connector that brings the power in, with its bundle of orange wires. */
function mains(f: Forge, x: number, z: number) {
  f.block('ceramic', [6.4, 1.5, 1.9], [x, 0.8, z], { tint: '#e5e0d2', r: 0.06 });
  f.block('ceramic', [6.0, 1.2, 1.5], [x, 2.0, z], { tint: '#d6d0c0', r: 0.08 });
  f.block('ceramic', [1.4, 1.5, 0.3], [x, 1.7, z + 0.92], { tint: '#cfc8b6', r: 0.05 });
  for (let i = 0; i < 12; i += 1) for (const s of [-1, 1]) {
    const px = x - 2.6 + i * 0.473;
    f.tube('rubber', [[px, 2.4, z + s * 0.34], [px * 0.9 + x * 0.1, 4.6, z + s * 0.4], [px * 0.6 + x * 0.4 - 1.6, 7.6, z - 2.2], [px * 0.4 + x * 0.6 - 4.5, 13, z - 3.4]], 0.17, { tint: ['#d8903a', '#23272d', '#c9b23a', '#b8382a'][(i + (s > 0 ? 1 : 0)) % 4], steps: 26 });
  }
}
/** A flat grey ribbon with one red edge, folded over the parts below it. */
function ribbon(f: Forge, from: number, to: number, z: number) {
  for (let k = 0; k < 20; k += 1) f.tube('plastic', [[from, 0.9, z + k * 0.15], [from + 0.3, 2.4, z + k * 0.15], [(from + to) / 2, 3.3 + Math.sin(k) * 0.02, z - 0.6 + k * 0.15], [to - 0.3, 2.5, z + k * 0.15], [to, 0.9, z + k * 0.15]], 0.078, { tint: k === 0 ? '#c03a2c' : '#aeb4bb', steps: 26 });
  for (const x of [from, to]) {
    f.block('plastic', [0.7, 0.9, 3.5], [x, 0.5, z + 1.42], { tint: '#15181d', r: 0.05 });
    f.block('plastic', [0.5, 0.4, 3.3], [x, 1.0, z + 1.42], { tint: '#2a2f37', r: 0.05 });
  }
}
/** An expansion card on edge, gold fingers in its slot. */
function card(f: Forge, x: number, z: number, w: number, tint: string) {
  f.block('ceramic', [w + 1, 0.9, 0.9], [x, 0.45, z], { tint: '#1d2127', r: 0.05 });
  f.block('plastic', [w, 5.2, 0.16], [x, 3.5, z], { tint, r: 0.02 });
  for (let i = 0; i < Math.floor(w / 0.3); i += 1) f.block('brass', [0.18, 0.5, 0.18], [x - w / 2 + 0.3 + i * 0.3, 1.1, z], { r: 0.01 });
  f.block('blackSteel', [w * 0.72, 3.4, 1.1], [x - w * 0.08, 4.1, z + 0.6], { tint: '#20252d', r: 0.18 });
  f.block('brass', [w * 0.72, 0.08, 0.06], [x - w * 0.08, 5.6, z + 1.16], { r: 0.02 });
  for (const s of [-1, 1]) f.ring('blackSteel', 1.25, 0.12, [x - w * 0.08 + s * w * 0.17, 4.1, z + 1.18], { rot: [Math.PI / 2, 0, 0], tint: '#0c0f13' });
}

function forgeScenery(f: Forge) {
  const long = CASE.x1 - CASE.x0, mid = (CASE.x0 + CASE.x1) / 2, back = CASE.back;
  // the wall of the case with its stamped ribs, and the edge the board is screwed to
  f.block('aluminium', [long, 26, 0.5], [mid, 12, back - 0.3], { tint: '#3d4651', r: 0.05 });
  for (let x = CASE.x0 + 3; x < CASE.x1; x += 6) {
    f.block('aluminium', [0.5, 24, 0.4], [x, 12, back + 0.05], { tint: '#4b5562', r: 0.12 });
    for (const y of [3.2, 8.2]) f.rod('steel', 0.26, 0.2, [x + 3, y, back + 0.05], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  // the housing of the light strip
  f.block('aluminium', [long, 0.8, 0.7], [mid, 11.9, back + 0.5], { tint: '#6d7885', r: 0.08 });
  f.block('blackSteel', [long, 1.4, 44], [mid, -0.95, 2.5], { tint: '#171b21', r: 0.05 });
  // screws through the board, on their brass feet
  for (let x = CASE.x0 + 6; x < CASE.x1; x += 20) for (const z of [-15.6, 11.5]) {
    f.ring('steel', 0.85, 0.12, [x, 0.04, z], { tint: '#d0c9b4' });
    f.rod('brass', 0.72, 0.1, [x, 0.06, z]);
    f.turned('steel', [[0, 0.5], [0.3, 0.48], [0.52, 0.3], [0.58, 0.1], [0.58, 0]], [x, 0.1, z]);
    f.block('blackSteel', [0.7, 0.1, 0.12], [x, 0.58, z], { r: 0.01 });
    f.block('blackSteel', [0.12, 0.1, 0.7], [x, 0.58, z], { r: 0.01 });
  }
  const { play, mover, swap, build } = PLACES;
  fins(f, play - 9.5, -12.5, 9, 2.6);
  chokes(f, play - 13.4, -9.8, 5);
  mains(f, play + 17.5, -11.5);
  card(f, mover - 13, -14, 12, '#12261f');
  ribbon(f, mover - 7, mover + 1.5, -13.4);
  fins(f, mover + 9, -13.2, 11, 3.4);
  mains(f, mover + 20, -13);
  chokes(f, mover + 16.4, -9.6, 5);
  fins(f, swap - 12.5, -12.6, 10, 3.2);
  chokes(f, swap - 17, -9.8, 6);
  card(f, swap + 14, -14.4, 13, '#10202a');
  ribbon(f, swap + 9, swap + 23, -10.6);
  fins(f, build - 11.5, -13, 10, 2.8);
  mains(f, build + 16.5, -12.4);
  chokes(f, build - 16, -10, 5);
  card(f, build + 27, -14, 12, '#12261f');
  fins(f, -27, -12, 9, 3);
}

/** The case, the board and everything on it that nobody touches. */
export function Case() {
  const { board } = useParts(printBoard);
  const wide = CASE.x1 - CASE.x0, deep = CASE.front - CASE.back;
  return (
    <group>
      <mesh material={board} position={[(CASE.x0 + CASE.x1) / 2, 0, (CASE.front + CASE.back) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[wide, deep]} />
      </mesh>
      <Forged name="boot-room-case" make={forgeScenery} />
      <mesh material={lamp('#dcebff', 1.7)} position={[(CASE.x0 + CASE.x1) / 2, 11.45, CASE.back + 0.62]}>
        <boxGeometry args={[wide - 2, 0.16, 0.3]} />
      </mesh>
      <SmallParts />
    </group>
  );
}
