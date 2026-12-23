import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { APP_BY_ID } from '../apps.ts';
import { chapterByStep } from '../chapters.ts';
import { Forged, lamp, type Forge } from '../exhibits/forge.tsx';
import type { Journey } from '../journey.ts';
import { carriedFrom } from '../relics.ts';
import { CANVAS_UI, drawWithFonts } from '../three/canvasText.ts';
import { Keepsake } from '../three/kit/Keepsake.tsx';
import { COLORS } from '../three/primitives.tsx';
import { rng } from '../three/textures.ts';
import { HALTS, type Halt } from './ride.ts';
import { front, ground, HILLS, LINE, PLATFORM, SHEET, STATIONS, TABLE, TERMINI } from './route.ts';

const nameOf = (h: Halt) => (h.kind === 'stop' ? chapterByStep[h.id].title : h.kind === 'app' ? APP_BY_ID[h.id].title : '发光迷宫游戏机');
const SIGN = { w: 2.05, h: 0.36, lean: 0.62 } as const;
const COLS = 4, CELL = { w: 512, h: 90 } as const;
const ROWS = Math.ceil(HALTS.length / COLS);

/** A name board stands at the visitor's side of the rails, or at the foot of a machine. */
function signAt(h: Halt): readonly [number, number, number] {
  if (h.kind === 'stop') {
    const z = h.at.z + PLATFORM + 0.62;
    return [h.at.x, ground(h.at.x, z) + 0.2, z];
  }
  const z = h.at.z + 1.36;
  return [h.at.x, Math.max(ground(h.at.x, z) + 0.2, h.at.y - 0.2), z];
}

function forgeSigns(f: Forge) {
  for (const h of HALTS) {
    const [x, y, z] = signAt(h);
    const rot = [-SIGN.lean, 0, 0] as const;
    f.block('blackSteel', [SIGN.w + 0.1, SIGN.h + 0.1, 0.05], [x, y, z - 0.03], { rot, r: 0.02 });
    f.block('brass', [SIGN.w + 0.14, 0.03, 0.07], [x, y - (SIGN.h / 2 + 0.05) * Math.cos(SIGN.lean), z - 0.03 + (SIGN.h / 2 + 0.05) * Math.sin(SIGN.lean)], { rot, r: 0.01 });
    const low = ground(x, z);
    for (const s of [-1, 1]) f.rod('brass', 0.028, Math.max(0.1, y - low), [x + s * 0.8, low + (y - low) / 2 - 0.02, z - 0.08], { sides: 10 });
  }
}
/** Platforms with their lamps, one per station; the pedestal of the post is let into them. */
function forgePlatforms(f: Forge) {
  for (const { at } of STATIONS) {
    const y = at.y - 0.07, low = ground(at.x, at.z);
    f.block('granite', [3.0, y - low + 0.02, 0.96], [at.x + 0.42, (y + low) / 2, at.z], { r: 0.05, tint: '#b9b1a4' });
    f.block('ceramic', [3.0, 0.012, 0.05], [at.x + 0.42, y + 0.014, at.z + 0.41], { r: 0.004, tint: '#f1d98a' });
    for (const x of [-0.86, 1.78]) {
      f.rod('blackSteel', 0.02, 0.86, [at.x + x, y + 0.43, at.z - 0.36], { sides: 8 });
      f.ball(lamp('#ffd9a0', 2.1), 0.055, [at.x + x, y + 0.9, at.z - 0.36]);
      f.rod('blackSteel', 0.075, 0.03, [at.x + x, y + 0.97, at.z - 0.36], { r2: 0.02, sides: 14 });
    }
  }
}
/** Model trees wherever nothing else stands: they give the table its size. */
function forgeTrees(f: Forge) {
  const r = rng(41);
  const greens = ['#3f6b46', '#4d7a4a', '#5d8450', '#2f5a42', '#7d9356'];
  let left = 190;
  for (let i = 0; i < 2600 && left; i += 1) {
    const x = (r() - 0.5) * (TABLE.w - 2.6), z = (r() - 0.5) * (TABLE.d - 2.2);
    const y = ground(x, z);
    if (!y || y > 8 * SHEET) continue;
    // clear of the rails, the boards, the platforms and the edges of the sheets
    if (LINE.some(({ p }, k) => k % 6 === 0 && Math.abs(p.x - x) < 0.95 && z - p.z < 1.35 && p.z - z < 1.75)) continue;
    // and out of the way of whoever looks at a platform
    if (STATIONS.some(({ at }) => x > at.x - 2.1 && x < at.x + 2.3 && z > at.z && z < at.z + 3.6)) continue;
    if (TERMINI.some((t) => Math.abs(t.at[0] - x) < 1.5 && z > t.at[2] && z < t.at[2] + 3.2)) continue;
    if (TERMINI.some((t) => Math.hypot(t.at[0] - x, (t.at[2] - z) * 0.9) < 1.9)) continue;
    if (HILLS.some((h) => Math.hypot(h.x - x, h.z - z) < h.r[0] + 0.4)) continue;
    if (Array.from({ length: 7 }, (_, k) => k).some((k) => Math.abs(front(k, x) - z) < 0.24)) continue;
    const h = 0.42 + r() * 0.5, tint = greens[Math.floor(r() * greens.length)];
    f.rod('walnut', 0.024, 0.16, [x, y + 0.07, z], { sides: 6 });
    for (let k = 0; k < 3; k += 1) f.rod('felt', 0.012, h * 0.5, [x, y + 0.12 + h * (0.22 + k * 0.24), z], { r2: 0.25 * (1 - k * 0.25) * (0.7 + h * 0.5), sides: 11, tint });
    left -= 1;
  }
}

function useNames() {
  const texture = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = CELL.w * COLS;
    el.height = CELL.h * ROWS;
    const c = el.getContext('2d')!;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    const font = (px: number) => `700 ${px}px ${CANVAS_UI}`;
    drawWithFonts([font(50)], HALTS.map(nameOf).join(''), () => {
      HALTS.forEach((h, i) => {
        const x = (i % COLS) * CELL.w, y = Math.floor(i / COLS) * CELL.h;
        const stop = h.kind === 'stop';
        c.fillStyle = stop ? '#f2ead8' : '#152029';
        c.fillRect(x, y, CELL.w, CELL.h);
        c.fillStyle = stop ? COLORS.world[chapterByStep[h.id].world] : '#ffbe4c';
        c.fillRect(x, y, 16, CELL.h);
        c.fillStyle = stop ? '#1a1d22' : '#ffe3ab';
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        const name = nameOf(h);
        let px = 52;
        for (c.font = font(px); c.measureText(name).width > CELL.w - 60; c.font = font((px -= 2)));
        c.fillText(name, x + CELL.w / 2 + 8, y + CELL.h / 2 + 3);
      });
    }, t);
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
function boards(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], normal: number[] = [], idx: number[] = [];
  const cos = Math.cos(SIGN.lean), sin = Math.sin(SIGN.lean);
  HALTS.forEach((h, i) => {
    const [x, y, z] = signAt(h);
    const u = (i % COLS) / COLS, v = 1 - Math.floor(i / COLS) / ROWS;
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(x + (dx * SIGN.w) / 2, y + (dy * SIGN.h * cos) / 2, z + 0.004 - (dy * SIGN.h * sin) / 2);
      uv.push(u + (dx + 1) / 2 / COLS, v - (1 - (dy + 1) / 2) / ROWS);
      normal.push(0, sin, cos);
    }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const none = () => undefined;

/** Everything a passenger sees at a stop: the name, the platform, and what is carried away from there. */
export function Stations({ journey, halt }: { journey: Journey; /** The halt the visitor stands at, or null while they look from afar. */ halt: Halt | null }) {
  const names = useNames();
  const geometry = useMemo(boards, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // the keepsake waits until the ride has come to rest, so nothing is built while the picture moves
  const [shown, show] = useState<Halt | null>(null);
  useEffect(() => {
    if (halt?.kind !== 'stop') return show(null);
    const wait = window.setTimeout(() => show(halt), 420);
    return () => window.clearTimeout(wait);
  }, [halt]);
  const gift = shown && shown === halt ? carriedFrom(shown.id, journey) : null;
  return (
    <group>
      <Forged name="map-platforms" make={forgePlatforms} />
      <Forged name="map-signs" make={forgeSigns} />
      <Forged name="map-trees" make={forgeTrees} />
      <mesh geometry={geometry} receiveShadow raycast={none}><meshStandardMaterial map={names} roughness={0.42} metalness={0} /></mesh>
      {gift ? <Keepsake key={shown!.id} rise kind={gift.kind} data={gift.data} name={gift.name} own={gift.own} position={[shown!.at.x + 1.02, shown!.at.y - 0.06, shown!.at.z + 0.1]} rotation={[0, -0.12, 0]} scale={0.46} /> : null}
    </group>
  );
}
