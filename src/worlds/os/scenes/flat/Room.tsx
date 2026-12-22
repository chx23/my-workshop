import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { rng } from '../../../../platform/three/textures.ts';
import { Boards } from '../parts.tsx';
import { DOOR, HALL, LAMP_X, ROOM, TABLE_AT, WALL_H } from './layout.ts';

const BACK = ROOM.z0;
const DOOR_W = 2.3;
const DOOR_H = 4.1;
const [DX0, DX1] = [DOOR[0] - DOOR_W / 2, DOOR[0] + DOOR_W / 2];
interface Hole { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** Windows: over the sideboard, and beside the dining table. */
const WINDOWS: readonly Hole[] = [{ x0: -7.6, x1: -3.6, y0: 2.5, y1: 5.7 }, { x0: 31.9, x1: 34.6, y0: 1.9, y1: 5.7 }];

/** Lime plaster: two tones and a few trowel marks, drawn once for every wall. */
function plaster(): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = el.height = 512;
  const c = el.getContext('2d')!;
  const r = rng(19);
  c.fillStyle = '#e9e5de';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i += 1) {
    const [x, y, s] = [r() * 512, r() * 512, 18 + r() * 70];
    c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(96,84,70,0.035)';
    for (const [ox, oy] of [[0, 0], [-512, 0], [0, -512]]) {
      c.beginPath();
      c.ellipse(x + ox, y + oy, s, s * 0.34, r() * 3, 0, Math.PI * 2);
      c.fill();
    }
  }
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  t.anisotropy = 4;
  return t;
}
let sheet: THREE.CanvasTexture | undefined;
const paints = new Map<string, THREE.Material>();
function paint(tint: string): THREE.Material {
  let m = paints.get(tint);
  if (!m) paints.set(tint, (m = new THREE.MeshStandardMaterial({ map: (sheet ??= plaster()), color: tint, roughness: 0.95, metalness: 0, envMapIntensity: 0.55 })));
  return m;
}

function Wall({ x0, x1, y0 = 0, y1 = WALL_H, tint }: { x0: number; x1: number; y0?: number; y1?: number; tint: string }) {
  return (
    <mesh material={paint(tint)} position={[(x0 + x1) / 2, (y0 + y1) / 2, BACK - 0.2]} receiveShadow castShadow>
      <boxGeometry args={[x1 - x0, y1 - y0, 0.4]} />
    </mesh>
  );
}
/** A stretch of wall with a window in it. */
function Around({ x0, x1, hole, tint }: { x0: number; x1: number; hole: Hole; tint: string }) {
  return (
    <group>
      <Wall x0={x0} x1={hole.x0} tint={tint} />
      <Wall x0={hole.x1} x1={x1} tint={tint} />
      <Wall x0={hole.x0} x1={hole.x1} y1={hole.y0} tint={tint} />
      <Wall x0={hole.x0} x1={hole.x1} y0={hole.y1} tint={tint} />
    </group>
  );
}

const TRIM = '#ded3bf';
/** Half an hour after sunset: the sky is still brighter than the houses, and lamps come on. */
function dusk(c: CanvasRenderingContext2D, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [k, v] of [[0, '#22345c'], [0.42, '#5a6488'], [0.68, '#b98078'], [0.86, '#e2a068'], [1, '#d38b58']] as const) g.addColorStop(k, v);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const r = rng(Math.round(w));
  for (let layer = 0; layer < 2; layer += 1) {
    let x = -10;
    while (x < w) {
      const bw = w * (0.07 + r() * 0.12);
      const bh = h * (layer ? 0.14 + r() * 0.2 : 0.26 + r() * 0.24);
      c.fillStyle = layer ? '#1b2136' : '#3b4463';
      c.fillRect(x, h - bh, bw, bh);
      c.fillStyle = layer ? 'rgba(255,205,128,0.9)' : 'rgba(255,205,140,0.4)';
      for (let yy = h - bh + 8; yy < h - 6; yy += 13) for (let xx = x + 6; xx < x + bw - 7; xx += 12) if (r() < 0.34) c.fillRect(xx, yy, 5, 7);
      x += bw + r() * 6;
    }
  }
}

function Window({ hole }: { hole: Hole }) {
  const [w, h] = [hole.x1 - hole.x0, hole.y1 - hole.y0];
  const [x, y] = [(hole.x0 + hole.x1) / 2, (hole.y0 + hole.y1) / 2];
  const bars = w > 3 ? [-w / 6, w / 6] : [0];
  return (
    <group position={[x, y, BACK]}>
      <Painting width={w} height={h} px={110} lit position={[0, 0, -0.34]} draw={dusk} deps={[]} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="enamel" tint={TRIM} size={[0.2, h + 0.4, 0.24]} position={[s * (w / 2 + 0.06), 0, 0]} />
          <Block mat="enamel" tint={TRIM} size={[w + 0.3, 0.2, 0.24]} position={[0, s * (h / 2 + 0.06), 0]} />
        </group>
      ))}
      <Block mat="enamel" tint={TRIM} size={[w + 0.8, 0.12, 0.62]} position={[0, -h / 2 - 0.2, 0.2]} bevel={0.04} />
      {bars.map((bx) => (
        <Block key={bx} mat="enamel" tint={TRIM} size={[0.1, h, 0.12]} position={[bx, 0, -0.08]} />
      ))}
      <Block mat="enamel" tint={TRIM} size={[w, 0.1, 0.12]} position={[0, h * 0.18, -0.08]} />
      {/* curtains, gathered to both sides */}
      <mesh material={material('steel')} position={[0, h / 2 + 0.34, 0.3]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.035, 0.035, w + 1.3, 12]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (w / 2 + 0.16), 0, 0.3]}>
          {[-0.24, -0.08, 0.08, 0.24].map((q, i) => (
            <mesh key={q} material={material('felt', '#7c5a3e')} position={[q, 0.02, i % 2 ? 0.05 : -0.02]} castShadow>
              <capsuleGeometry args={[0.1, h + 0.36, 4, 12]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

const leaf = new THREE.SphereGeometry(1, 14, 10);
function Plant({ at, scale = 1, seed = 3 }: { at: V3; scale?: number; seed?: number }) {
  const r = rng(seed);
  return (
    <group position={[...at]} scale={scale}>
      <mesh material={material('ceramic', '#b5674a')} position={[0, 0.26, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.26, 0.52, 28]} />
      </mesh>
      <mesh material={material('rubber', '#3b2a1e')} position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.32, 0.32, 0.05, 24]} />
      </mesh>
      {Array.from({ length: 15 }, (_, i) => {
        const a = i * 2.4 + r() * 0.5;
        const up = 0.35 + r() * 0.75;
        return (
          <group key={i} position={[0, 0.5, 0]} rotation={[0, a, 0]}>
            <mesh geometry={leaf} material={material('plastic', ['#4f7a48', '#3d6540', '#6b9156'][i % 3])} position={[0.12 + (1.2 - up) * 0.36, up, 0]} rotation={[0, 0, -0.5 - (1.1 - up) * 0.8]} scale={[0.09, 0.32, 0.17]} castShadow />
          </group>
        );
      })}
    </group>
  );
}

/** A pendant lamp whose bulb hides under its shade. Its light is the room's own lamp. */
function Pendant({ at, cord }: { at: V3; cord: number }) {
  return (
    <group position={[...at]}>
      <mesh material={material('rubber', '#1d1712')} position={[0, 0.5 + cord / 2, 0]}>
        <cylinderGeometry args={[0.022, 0.022, cord, 8]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.46, 0]}>
        <cylinderGeometry args={[0.09, 0.13, 0.18, 20]} />
      </mesh>
      <mesh position={[0, 0.16, 0]} castShadow={false}>
        <cylinderGeometry args={[0.16, 0.86, 0.52, 48, 1, true]} />
        <meshStandardMaterial color="#c98a4a" emissive="#ff9d4a" emissiveIntensity={0.42} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <sphereGeometry args={[0.17, 24, 18]} />
        <meshBasicMaterial color="#ffe2ae" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Front() {
  return (
    <group position={[DOOR[0], 0, BACK]}>
      {/* the stairwell behind the door is lit */}
      <Painting width={3.4} height={4.4} px={60} lit position={[0, 2.1, -1.9]} deps={[]} draw={(c, w, h) => {
        const g = c.createRadialGradient(w * 0.5, h * 0.2, 6, w * 0.5, h * 0.42, h * 0.8);
        g.addColorStop(0, '#e2bd84');
        g.addColorStop(0.5, '#8a6a47');
        g.addColorStop(1, '#3a2d22');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(40,28,20,0.5)';
        for (let i = 0; i < 6; i += 1) c.fillRect(w * (0.42 + i * 0.1), h * (0.94 - i * 0.07), w, h * 0.022);
      }} />
      <mesh material={material('granite')} position={[0, -0.06, -1.1]} receiveShadow>
        <boxGeometry args={[3.2, 0.1, 1.9]} />
      </mesh>
      {[-1, 1].map((s) => (
        <Block key={s} mat="enamel" tint={TRIM} size={[0.26, DOOR_H + 0.14, 0.3]} position={[s * (DOOR_W / 2 + 0.1), DOOR_H / 2, 0.02]} />
      ))}
      <Block mat="enamel" tint={TRIM} size={[DOOR_W + 0.62, 0.3, 0.32]} position={[0, DOOR_H + 0.12, 0.02]} />
      {/* the leaf stands open into the stairwell */}
      <group position={[DOOR_W / 2, 0, -0.3]} rotation={[0, 1.78, 0]}>
        <group position={[DOOR_W / 2, 0, 0]}>
          <Block mat="walnut" tint="#8a4f3a" size={[DOOR_W, DOOR_H - 0.05, 0.14]} position={[0, DOOR_H / 2, 0]} bevel={0.03} />
          {[1.0, 2.95].map((y, i) => (
            <Block key={y} mat="walnut" tint="#7a4432" size={[DOOR_W - 0.6, i ? 1.7 : 1.3, 0.06]} position={[0, y, 0.07]} bevel={0.03} />
          ))}
          <mesh material={material('brass')} position={[0.9, 1.95, 0.16]} castShadow>
            <sphereGeometry args={[0.11, 24, 18]} />
          </mesh>
        </group>
      </group>
      <Block mat="felt" tint="#6d5a48" size={[2.3, 0.06, 1.2]} position={[0, 0.03, 1.0]} bevel={0.03} />
    </group>
  );
}

const TILE = '#d9d6c8';
function Kitchen() {
  const x0 = 0.95;
  const x1 = 5.0;
  const w = x1 - x0;
  const mid = (x0 + x1) / 2;
  const z = -2.76;
  return (
    <group>
      <Painting width={w + 0.1} height={1.35} px={90} position={[mid, 2.2, BACK + 0.012]} deps={[]} draw={(c, cw, h) => {
        c.fillStyle = '#8d8a80';
        c.fillRect(0, 0, cw, h);
        const r = rng(5);
        const s = h / 3;
        for (let j = 0; j < 3; j += 1) for (let i = 0; i * s * 2 < cw + s; i += 1) {
          const v = 0.93 + r() * 0.07;
          c.fillStyle = `rgb(${216 * v},${212 * v},${198 * v})`;
          c.fillRect(i * s * 2 - (j % 2 ? s : 0) + 1.5, j * s + 1.5, s * 2 - 3, s - 3);
        }
      }} />
      <Block mat="blackSteel" size={[w - 0.1, 0.2, 1.3]} position={[mid, 0.1, z]} />
      {[0, 1, 2].map((i) => {
        const cw = w / 3;
        return (
          <group key={i} position={[x0 + cw * (i + 0.5), 0.82, z]}>
            <Block mat="enamel" tint="#5d7669" size={[cw - 0.03, 1.26, 1.4]} bevel={0.03} />
            <Block mat="enamel" tint="#678174" size={[cw - 0.24, 0.98, 0.06]} position={[0, -0.03, 0.71]} bevel={0.03} />
            <mesh material={material('brass')} position={[cw * 0.28, 0.24, 0.8]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.035, 0.2, 4, 12]} />
            </mesh>
          </group>
        );
      })}
      <Block mat="granite" tint="#cfc6b6" size={[w + 0.14, 0.12, 1.6]} position={[mid, 1.5, z + 0.03]} bevel={0.04} />
      {/* kettle and cups */}
      <group position={[x1 - 0.42, 1.56, -2.5]}>
        <mesh material={material('enamel', '#c9553a')} position={[0, 0.27, 0]} scale={[1, 0.9, 1]} castShadow>
          <sphereGeometry args={[0.31, 32, 24]} />
        </mesh>
        <mesh material={material('enamel', '#c9553a')} position={[0.32, 0.34, 0.06]} rotation={[0, 0, -0.9]} castShadow>
          <cylinderGeometry args={[0.05, 0.08, 0.34, 14]} />
        </mesh>
        <mesh material={material('blackSteel')} position={[0, 0.5, 0]}>
          <torusGeometry args={[0.23, 0.03, 10, 30, Math.PI]} />
        </mesh>
      </group>
    </group>
  );
}

function Sideboard() {
  return (
    <group position={[-6.75, 0, 1.4]}>
      <Block mat="walnut" tint="#a97a52" size={[3.1, 0.86, 1.8]} position={[0, 0.5, 0]} bevel={0.05} />
      <Block mat="walnut" tint="#8f6444" size={[3.3, 0.1, 1.96]} position={[0, 0.97, 0]} bevel={0.04} />
      {[-0.76, 0.76].map((x) => (
        <group key={x}>
          <Block mat="walnut" tint="#b98a5e" size={[1.4, 0.64, 0.05]} position={[x, 0.5, 0.91]} bevel={0.03} />
          <mesh material={material('brass')} position={[x, 0.6, 0.97]}>
            <sphereGeometry args={[0.055, 16, 12]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Frame({ at, w, h, draw }: { at: V3; w: number; h: number; draw: (c: CanvasRenderingContext2D, w: number, h: number) => void }) {
  return (
    <group position={[...at]}>
      <Block mat="beech" tint="#a87f56" size={[w + 0.24, h + 0.24, 0.1]} bevel={0.03} />
      <Painting width={w} height={h} px={90} position={[0, 0, 0.056]} draw={draw} deps={[]} />
    </group>
  );
}

const hills = (sky: string, tones: readonly string[]) => (c: CanvasRenderingContext2D, w: number, h: number) => {
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#e8b45c';
  c.beginPath();
  c.arc(w * 0.68, h * 0.34, h * 0.13, 0, Math.PI * 2);
  c.fill();
  tones.forEach((tone, i) => {
    c.fillStyle = tone;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) c.lineTo(x, h * (0.5 + i * 0.15 + Math.sin(x / w * (3.2 + i) + i * 2) * 0.07));
    c.lineTo(w, h);
    c.fill();
  });
};

/** The shared flat at dusk. Everything here is furniture; what the acts use is built elsewhere. */
export function Room() {
  const [left, right] = WINDOWS;
  const split = DX1 + 0.3;
  return (
    <group>
      <Boards x0={ROOM.x0} x1={ROOM.x1} z0={BACK} z1={ROOM.z1} tint="#8d8068" wood="beech" />
      {/* the cut edge of the floor: from far away the flat is a doll's house */}
      <Block mat="walnut" tint="#6b4a33" size={[ROOM.x1 - ROOM.x0 + 0.8, 0.7, 0.3]} position={[(ROOM.x0 + ROOM.x1) / 2, -0.36, ROOM.z1 + 0.2]} bevel={0.06} />
      <Around x0={ROOM.x0} x1={0.2} hole={left} tint="#b9a88c" />
      {[[ROOM.x0, 1, '#a89a80'], [ROOM.x1, -1, '#86685a']].map(([x, s, tint]) => (
        <group key={x} position={[x as number, 0, 0.6]}>
          <mesh material={paint(tint as string)} position={[-0.2 * (s as number), WALL_H / 2, 0]} receiveShadow castShadow>
            <boxGeometry args={[0.4, WALL_H, 8.8]} />
          </mesh>
          <Block mat="enamel" tint={TRIM} size={[0.1, 0.36, 8.8]} position={[0.05 * (s as number), 0.18, 0]} bevel={0.03} />
        </group>
      ))}
      <Wall x0={0.2} x1={DX0} tint="#b9a88c" />
      <Wall x0={DX0} x1={DX1} y0={DOOR_H} tint="#b9a88c" />
      <Wall x0={DX1} x1={split} tint="#b9a88c" />
      <Wall x0={split} x1={21.2} tint="#6f8a86" />
      <Around x0={21.2} x1={ROOM.x1} hole={right} tint="#93705f" />
      {[split, 21.2].map((x) => (
        <Block key={x} mat="enamel" tint={TRIM} size={[0.3, WALL_H, 0.5]} position={[x, WALL_H / 2, BACK]} />
      ))}
      <Block mat="walnut" size={[ROOM.x1 - ROOM.x0 + 0.3, 0.16, 0.66]} position={[(ROOM.x0 + ROOM.x1) / 2, WALL_H + 0.06, BACK - 0.14]} bevel={0.04} />
      {[[ROOM.x0, DX0 - 0.2], [DX1 + 0.2, ROOM.x1]].map(([a, b]) => (
        <Block key={a} mat="enamel" tint={TRIM} size={[b - a, 0.36, 0.1]} position={[(a + b) / 2, 0.18, BACK + 0.05]} bevel={0.03} />
      ))}
      {WINDOWS.map((w) => (
        <Window key={w.x0} hole={w} />
      ))}
      <Front />
      <Kitchen />
      <Sideboard />
      <Plant at={[-3.35, 0, -2.85]} scale={0.9} />
      <Plant at={[21.9, 0, -2.6]} scale={1.35} seed={8} />
      {LAMP_X.map((x) => (
        <Pendant key={x} at={[x, 8.1, 0.8]} cord={9} />
      ))}
      {/* rugs keep the three corners apart */}
      <mesh position={[HALL, 0.012, 1.3]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={material('felt', '#3f5b5a')} scale={[1.75, 1, 1]}>
        <circleGeometry args={[4.0, 72]} />
      </mesh>
      <mesh position={[TABLE_AT[0], 0.012, TABLE_AT[2]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={material('felt', '#5e342d')}>
        <circleGeometry args={[4.6, 80]} />
      </mesh>
      <mesh position={[TABLE_AT[0], 0.014, TABLE_AT[2]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={material('felt', '#a1845a')}>
        <ringGeometry args={[4.24, 4.36, 80]} />
      </mesh>
      <Frame at={[22.5, 4.5, BACK + 0.07]} w={1.5} h={1.9} draw={hills('#d8c7a4', ['#8aa08c', '#567a72', '#2f4f52'])} />
    </group>
  );
}
