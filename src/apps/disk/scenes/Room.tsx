import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forge, roundedRect, washer, type Piece } from '../../../platform/exhibits/forge.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { Pieces } from './DriveUnit.tsx';
import type { DiskParts } from './forge.ts';
import { PLACES, PLATTER, ROOM } from './layout.ts';

type Spot = readonly [x: number, y: number, z: number];

/** Repeated blocks of one size and one material, drawn in a single call. */
export function Rows({ at, size, mat, tint, bevel = 0.03, cast = false }: { at: readonly Spot[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(...p)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

const LENGTH = ROOM.x1 - ROOM.x0, MID = (ROOM.x0 + ROOM.x1) / 2;
const BENCH = { z0: -5.2, z1: 7.2 } as const;
const PANEL = 3;

/** The bench top: steel with a hole every few centimetres, so the clean air can go straight down. */
function perforated(): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = el.height = 256;
  const c = el.getContext('2d')!;
  c.fillStyle = '#6d7880';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i += 1) {
    c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '20,30,36'},0.05)`;
    c.fillRect((i * 97) % 256, (i * 53) % 256, 30 + (i % 40), 1);
  }
  for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) {
    const px = 32 + x * 64, py = 32 + y * 64;
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.beginPath();
    c.arc(px, py + 1.5, 11, 0, 7);
    c.fill();
    c.fillStyle = '#0b0f12';
    c.beginPath();
    c.arc(px, py, 10, 0, 7);
    c.fill();
  }
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(LENGTH / 2, (BENCH.z1 - BENCH.z0) / 2);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The next room through the window, under yellow light: steppers and a row of tubes, out of focus. */
function yellowRoom(): THREE.CanvasTexture {
  const w = 1024, h = 256, el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const c = el.getContext('2d')!;
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#ffc046');
  sky.addColorStop(0.45, '#d98713');
  sky.addColorStop(1, '#5a3205');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.filter = 'blur(2.5px)';
  c.fillStyle = '#ffe9a8';
  for (let x = 20; x < w; x += 148) c.fillRect(x, 18, 116, 9);
  for (const [x, y, bw, bh] of [[30, 96, 150, 160], [200, 130, 90, 126], [330, 78, 190, 178], [560, 120, 120, 136], [700, 88, 170, 168], [900, 130, 110, 126]] as const) {
    c.fillStyle = '#4a2b06';
    c.fillRect(x, y, bw, bh);
    c.fillStyle = 'rgba(255,205,96,0.55)';
    c.fillRect(x + 12, y + 16, bw * 0.36, bh * 0.22);
    c.fillStyle = 'rgba(255,190,70,0.3)';
    c.fillRect(x, y, bw, 5);
  }
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Small things of the bench, joined by material: the lid with its label side down, a tray of screws, tools. */
function bits(f: Forge) {
  // the lid, leaning behind the bench
  const lid = roundedRect(8.6, 6.0, 0.34);
  f.cut('aluminium', lid, 0.12, [0, 3.0, 0], { bevel: 0.04, tint: '#a9b2b9' });
  const raised = new THREE.Shape();
  raised.absarc(-1.1, 0, 2.55, 0, Math.PI * 2, false);
  f.cut('aluminium', raised, 0.05, [0, 3.0, 0.11], { bevel: 0.02, tint: '#b9c2c9' });
  f.cut('blackSteel', washer(0.34, 0), 0.02, [-1.1, 3.0, 0.16], { bevel: 0.005 });
}
function tools(f: Forge) {
  // a torx driver
  f.rod('enamel', 0.17, 1.35, [0, 0.19, 0], { rot: [0, 0, Math.PI / 2], tint: '#1f6fa8', sides: 8 });
  f.rod('blackSteel', 0.13, 0.2, [0.76, 0.19, 0], { rot: [0, 0, Math.PI / 2] });
  f.rod('steel', 0.055, 1.3, [1.4, 0.19, 0], { rot: [0, 0, Math.PI / 2] });
  // tweezers
  f.block('steel', [2.0, 0.035, 0.09], [0.3, 0.05, 0.62], { rot: [0, 0.05, 0], r: 0.01 });
  f.block('steel', [2.0, 0.035, 0.09], [0.3, 0.09, 0.7], { rot: [0, -0.05, 0], r: 0.01 });
  // a round tray with the seven screws of the lid
  f.turned('blackSteel', [[0, 0.05], [0.62, 0.05], [0.66, 0.2], [0.72, 0.2], [0.7, 0], [0, 0]], [2.75, 0, 0.3]);
  for (let k = 0; k < 7; k += 1) {
    const a = k * 2.4, r = 0.12 + 0.055 * k;
    f.rod('steel', 0.075, 0.05, [2.75 + r * Math.cos(a), 0.11 + (k % 2) * 0.04, 0.3 + r * Math.sin(a)], { rot: [0.3 * (k % 3), 0, 0.2] });
  }
}
/** A box to reach into with gloves on. */
function gloveBox(f: Forge) {
  f.block('steel', [5.2, 0.3, 3], [0, 0.15, 0], { r: 0.05 });
  f.block('ceramic', [5.2, 0.34, 3], [0, 3.55, 0], { r: 0.08, tint: '#dfe6ea' });
  for (const [x, z] of [[-2.5, 1.4], [2.5, 1.4], [-2.5, -1.4], [2.5, -1.4]] as const) f.block('steel', [0.14, 3.2, 0.14], [x, 1.8, z], { r: 0.03 });
  for (const x of [-1.2, 1.2]) {
    f.add('steel', new THREE.TorusGeometry(0.62, 0.1, 14, 48), { at: [x, 1.75, 1.5] });
    f.add('blackSteel', new THREE.TorusGeometry(0.55, 0.05, 12, 48), { at: [x, 1.75, 1.42] });
    // the gloves hang inside
    f.tube('rubber', [[x, 1.75, 1.4], [x * 0.95, 1.6, 0.85], [x * 0.8, 1.15, 0.45], [x * 0.7, 0.75, 0.3]], 0.36, { tint: '#22282d', steps: 24 });
    f.ball('rubber', 0.36, [x * 0.68, 0.68, 0.3], { tint: '#22282d' });
  }
}
/** A cassette of blank platters standing on edge. */
function cassette(f: Forge) {
  f.block('plastic', [3.6, 0.2, 2.4], [0, 0.1, 0], { r: 0.05, tint: '#d8dee2' });
  for (const z of [-1.1, 1.1]) f.block('plastic', [3.6, 1.0, 0.16], [0, 0.6, z], { r: 0.05, tint: '#d8dee2' });
}

const made = (make: (f: Forge) => void): readonly Piece[] => {
  const f = new Forge();
  make(f);
  return f.done();
};

export function Room({ parts }: { parts: DiskParts }) {
  const p = useParts(() => {
    const holes = perforated(), yellow = yellowRoom();
    const top = new THREE.MeshStandardMaterial({ map: holes, metalness: 0.55, roughness: 0.42, envMapIntensity: 0.9 });
    const window_ = new THREE.MeshBasicMaterial({ map: yellow, toneMapped: false, color: '#b9b2a2' });
    const pieces = { bits: made(bits), tools: made(tools), gloveBox: made(gloveBox), cassette: made(cassette) };
    return {
      top,
      window_,
      pieces,
      dispose() {
        [holes, yellow, top, window_].forEach((x) => x.dispose());
        Object.values(pieces).flat().forEach((x) => x.geometry.dispose());
      },
    };
  });
  const { panels, seams, slats, feet } = useMemo(() => {
    const panels: Spot[] = [], seams: Spot[] = [], slats: Spot[] = [], feet: Spot[] = [];
    for (let x = ROOM.x0 - 6; x < ROOM.x1 + 8; x += PANEL) {
      panels.push([x + PANEL / 2, 2.1, ROOM.wall]);
      seams.push([x, 4.4, ROOM.wall + 0.08]);
      for (let k = 0; k < 9; k += 1) slats.push([x + PANEL / 2, -1.9 + k * 0.17, ROOM.wall + 0.12]);
      feet.push([x, -1.9, BENCH.z1 - 0.6]);
    }
    return { panels, seams, slats, feet };
  }, []);
  const depth = BENCH.z1 - BENCH.z0;
  return (
    <group>
      <Rows at={panels} size={[PANEL - 0.05, 6.2, 0.2]} mat="enamel" tint="#54646f" bevel={0.03} />
      <Rows at={seams} size={[0.12, 11, 0.12]} mat="aluminium" tint="#6f7b84" bevel={0.03} />
      <Rows at={slats} size={[PANEL - 0.4, 0.08, 0.1]} mat="aluminium" tint="#46525a" bevel={0.02} />
      {/* the window to the yellow room runs along the whole wall */}
      <mesh position={[MID, 7.0, ROOM.wall - 0.4]} material={p.window_}>
        <planeGeometry args={[LENGTH + 20, 3.4]} />
      </mesh>
      <Block mat="aluminium" tint="#8a959d" size={[LENGTH + 20, 0.22, 0.44]} position={[MID, 5.32, ROOM.wall + 0.06]} />
      <Block mat="aluminium" tint="#8a959d" size={[LENGTH + 20, 0.22, 0.44]} position={[MID, 8.72, ROOM.wall + 0.06]} />
      <Block mat="enamel" tint="#54646f" size={[LENGTH + 20, 5, 0.2]} position={[MID, 11.3, ROOM.wall]} cast={false} />
      {/* bench */}
      <mesh position={[MID, 0, (BENCH.z0 + BENCH.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={p.top} receiveShadow>
        <planeGeometry args={[LENGTH + 20, depth]} />
      </mesh>
      <Block mat="steel" size={[LENGTH + 20, 0.36, 0.3]} position={[MID, -0.17, BENCH.z1]} bevel={0.12} />
      <Block mat="steel" size={[LENGTH + 20, 0.7, 0.16]} position={[MID, 0.3, BENCH.z0]} bevel={0.05} />
      <Rows at={feet} size={[0.3, 3.4, 0.3]} mat="steel" bevel={0.05} />
      <Block mat="blackSteel" tint="#1a2126" size={[LENGTH + 20, 0.2, 26]} position={[MID, -3.7, 2]} cast={false} />
      {Object.values(PLACES).map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Block mat="rubber" tint="#173a4e" size={[12.6, 0.08, 7.4]} position={[-1.95, 0.05, 0.6]} bevel={0.03} />
          <group position={[13.4, 0, -0.6]} rotation={[0, -0.24, 0]}>
            <Pieces of={p.pieces.cassette} />
            {Array.from({ length: 7 }, (_, i) => (
              <mesh key={i} geometry={parts.platter} material={parts.mirror} position={[-1.35 + i * 0.45, PLATTER * 0.42 + 0.22, 0]} rotation={[0, Math.PI / 2 - 0.1, 0]} scale={0.42} castShadow />
            ))}
          </group>
          <group position={[-9.6, 0.02, -2.2]} rotation={[-0.2, 0.5, 0]}>
            <Pieces of={p.pieces.bits} />
          </group>
          <group position={[-11.4, 0.09, 2.6]} rotation={[0, 0.5, 0]}>
            <Pieces of={p.pieces.tools} />
          </group>
          <group position={[15.2, 0.02, -2.6]}>
            <Pieces of={p.pieces.gloveBox} />
            <mesh material={material('glass')} position={[0, 1.85, 0]}>
              <boxGeometry args={[5.0, 3.1, 2.8]} />
            </mesh>
          </group>
        </group>
      ))}
      <Engraving text="无尘室" height={0.5} weight={600} color="#c9d6de" position={[PLACES.play - 7.6, 4.6, ROOM.wall + 0.14]} />
    </group>
  );
}
