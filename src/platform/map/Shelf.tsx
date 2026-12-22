import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import { Forged, lamp, type Forge } from '../exhibits/forge.tsx';
import type { RelicData } from '../relics.ts';
import { CANVAS_UI, drawWithFonts } from '../three/canvasText.ts';
import { Keepsake, BIT_TINTS, PIXEL_TINTS } from '../three/kit/Keepsake.tsx';
import { ART } from '../three/kit/keepsakeArt.ts';
import { material } from '../three/kit/materials.ts';
import { codeFont, uiFont } from '../three/kit/Painting.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import type { Shelved } from './progress.ts';

export const COLS = 9;
const ROWS = 3, CW = 2.74, RH = 2.62, DEPTH = 1.5;
export const SHELF = { y: 3.1, z: -11.3, w: COLS * CW, h: ROWS * RH } as const;
/** Middle of a place's front edge. The first keepsake is at the top left. */
export function placeAt(i: number): [number, number, number] {
  return [((i % COLS) - (COLS - 1) / 2) * CW, SHELF.y + (ROWS - 1 - Math.floor(i / COLS)) * RH, SHELF.z];
}

function forgeCabinet(f: Forge) {
  const { w, h, y, z } = SHELF;
  f.block('walnut', [w + 0.7, h + 0.5, 0.2], [0, y + h / 2, z - DEPTH / 2 - 0.1], { r: 0.04, tint: '#6f635b' });
  for (const s of [-1, 1]) {
    f.block('walnut', [0.36, h + 11, DEPTH + 0.3], [(s * (w + 0.4)) / 2, y + h / 2 - 5.2, z], { r: 0.06 });
    f.block('brass', [0.06, h + 0.3, 0.05], [(s * (w + 0.4)) / 2, y + h / 2, z + DEPTH / 2 + 0.16], { r: 0.01 });
  }
  for (let r = 0; r <= ROWS; r += 1) {
    f.block('walnut', [w + 0.2, 0.16, DEPTH + 0.1], [0, y - 0.08 + r * RH, z], { r: 0.03 });
    f.block('brass', [w + 0.1, 0.05, 0.03], [0, y - 0.08 + r * RH, z + DEPTH / 2 + 0.06], { r: 0.008 });
    // picture lights behind the lip of each board
    if (r) f.block(lamp('#ffd293', 1.5), [w - 0.4, 0.03, 0.05], [0, y - 0.18 + r * RH, z + DEPTH / 2 - 0.04]);
  }
  f.block('walnut', [w + 1.1, 0.3, DEPTH + 0.7], [0, y + h + 0.16, z], { r: 0.07 });
  f.block('brass', [w + 1.12, 0.05, DEPTH + 0.72], [0, y + h + 0.02, z], { r: 0.012 });
  f.block('walnut', [w + 0.5, 3.4, DEPTH + 0.2], [0, y - 1.95, z], { r: 0.05, tint: '#8f8178' });
  for (let i = 1; i < COLS; i += 1) f.block('blackSteel', [0.03, 3.2, 0.02], [(i - COLS / 2) * CW, y - 1.95, z + DEPTH / 2 + 0.11]);
}
/** One plinth, carved with a brass edge; twenty-five of them. */
const PLINTH = { w: 2.2, h: 0.74, d: 0.92 } as const;

const CELL = { w: 400, face: 262, name: 140 } as const;
const GRID = 5;
const FACE = { w: 1.86, h: (1.86 * CELL.face) / CELL.w } as const;

function drawFace(c: CanvasRenderingContext2D, item: Shelved) {
  const { w, face: h } = CELL;
  c.fillStyle = '#0f151b';
  c.fillRect(0, 0, w, h);
  if (item.kind === 'byte') {
    const { pattern } = item.data as RelicData['byte'];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffc65a';
    c.font = codeFont(62, 700);
    c.fillText(pattern.toString(2).padStart(8, '0'), w / 2, h * 0.36);
    c.fillStyle = '#efe6d4';
    c.font = uiFont(70, 700);
    c.fillText(String(pattern), w / 2, h * 0.73);
  } else if (item.kind === 'image' || item.kind === 'drawing' || item.kind === 'picture') {
    const d = item.data as { size?: number; width?: number; height?: number; pixels: readonly number[] };
    const cols = d.size ?? d.width!, rows = d.size ?? d.height!;
    const k = Math.min((w - 24) / cols, (h - 24) / rows);
    d.pixels.forEach((v, i) => {
      c.fillStyle = `#${(d.size ? BIT_TINTS[v ? 1 : 0] : PIXEL_TINTS[v % PIXEL_TINTS.length]).getHexString()}`;
      c.fillRect((w - cols * k) / 2 + (i % cols) * k + k * 0.05, (h - rows * k) / 2 + Math.floor(i / cols) * k + k * 0.05, k * 0.9, k * 0.9);
    });
  } else {
    const draw = ART[item.kind] as (c: CanvasRenderingContext2D, w: number, h: number, d: unknown) => void;
    draw(c, w, h, item.data);
  }
}

/** Long names take two lines, so that they stay readable from the visitor's place. */
export function nameRows(name: string): readonly string[] {
  if (name.length <= 6) return [name];
  const cut = name[4] === '的' ? 5 : 4;
  return [name.slice(0, cut), name.slice(cut)];
}

/** Every picture and every name in one sheet, so the far shelf is two draws however full it is. */
function useSheet(items: readonly Shelved[]) {
  const { canvas, texture } = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = CELL.w * GRID;
    el.height = (CELL.face + CELL.name) * GRID;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return { canvas: el, texture: t };
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    const c = canvas.getContext('2d')!;
    const text = items.map((i) => i.name + (i.data ? JSON.stringify(i.data) : '')).join('') + '个跑出无结果层参数带回数排好了号条记录翻看走步题全对了公钥…';
    drawWithFonts([uiFont(20), uiFont(20, 700), codeFont(20), `600 20px ${CANVAS_UI}`], text, () => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      items.forEach((item, i) => {
        c.save();
        c.translate((i % GRID) * CELL.w, Math.floor(i / GRID) * (CELL.face + CELL.name));
        c.beginPath();
        c.rect(0, 0, CELL.w, CELL.face + CELL.name);
        c.clip();
        if (item.data) {
          c.save();
          c.beginPath();
          c.rect(0, 0, CELL.w, CELL.face);
          c.clip();
          drawFace(c, item);
          c.restore();
        }
        c.setTransform(1, 0, 0, 1, (i % GRID) * CELL.w, Math.floor(i / GRID) * (CELL.face + CELL.name));
        c.fillStyle = item.data ? '#f5dfae' : '#c8b189';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `600 64px ${CANVAS_UI}`;
        const rows = nameRows(item.name);
        rows.forEach((row, k) => c.fillText(row, CELL.w / 2, CELL.face + CELL.name * (rows.length > 1 ? 0.27 + 0.49 * k : 0.52)));
        c.restore();
      });
    }, texture);
    texture.needsUpdate = true;
  }, [canvas, texture, items]);
  return texture;
}
/** Quads cut from the sheet: `part` picks the picture or the name of a cell. */
function quads(list: readonly number[], w: number, h: number, part: 'face' | 'name', put: (i: number) => [number, number, number]) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const row = CELL.face + CELL.name, H = row * GRID;
  list.forEach((i, n) => {
    const [x, y, z] = put(i);
    pos.push(x - w / 2, y - h / 2, z, x + w / 2, y - h / 2, z, x + w / 2, y + h / 2, z, x - w / 2, y + h / 2, z);
    const u0 = (i % GRID) / GRID, u1 = u0 + 1 / GRID;
    const top = Math.floor(i / GRID) * row + (part === 'face' ? 0 : CELL.face), bottom = top + (part === 'face' ? CELL.face : CELL.name);
    uv.push(u0, 1 - bottom / H, u1, 1 - bottom / H, u1, 1 - top / H, u0, 1 - top / H);
    idx.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Warm light falling down the back of each compartment. */
let wash: THREE.MeshBasicMaterial | null = null;
function washMaterial() {
  if (wash) return wash;
  const el = document.createElement('canvas');
  el.width = 4;
  el.height = 128;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,196,120,0.62)');
  g.addColorStop(0.45, 'rgba(255,170,90,0.2)');
  g.addColorStop(1, 'rgba(255,150,70,0.03)');
  c.fillStyle = g;
  c.fillRect(0, 0, 4, 128);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  return (wash = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
}

/** Where an opened keepsake is held up to the visitor. */
export const SHOWN: readonly [number, number, number] = [-1.2, 5.2, -5.4];

/**
 * The shelf of keepsakes: what each chapter handed over, with the player's own content in it.
 * From afar it is a handful of draws; the one that is opened becomes the full object.
 */
export function Shelf({ items, hovered, picked, reach, onHover, onPick }: {
  items: readonly Shelved[];
  hovered: string | null;
  picked: string | null;
  /** Whether single places answer the pointer; from the table the whole shelf is one target. */
  reach: boolean;
  onHover: (id: string | null) => void;
  onPick: (id: string | null) => void;
}) {
  const sheet = useSheet(items);
  const plinths = useRef<THREE.InstancedMesh>(null), frames = useRef<THREE.InstancedMesh>(null), edge = useRef<THREE.Mesh>(null), show = useRef<THREE.Group>(null);
  const own = useMemo(() => items.flatMap((it, i) => (it.data ? [i] : [])), [items]);
  const open = items.findIndex((i) => i.chapterId === picked && i.data);
  const faces = useMemo(() => quads(own.filter((i) => i !== open), FACE.w, FACE.h, 'face', (i) => {
    const [x, y, z] = placeAt(i);
    return [x, y + PLINTH.h + 0.1 + FACE.h / 2, z + 0.13];
  }), [own, open]);
  const names = useMemo(() => quads(items.map((_, i) => i), 1.96, (1.96 * CELL.name) / CELL.w, 'name', (i) => {
    const [x, y, z] = placeAt(i);
    return [x, y + PLINTH.h / 2 + 0.01, z + 0.1 + PLINTH.d / 2 + 0.032];
  }), [items]);
  useEffect(() => () => faces.dispose(), [faces]);
  useEffect(() => () => names.dispose(), [names]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach((it, i) => {
      const [x, y, z] = placeAt(i);
      o.position.set(x, y + PLINTH.h / 2, z + 0.1);
      o.scale.set(PLINTH.w, PLINTH.h, PLINTH.d);
      o.updateMatrix();
      plinths.current!.setMatrixAt(i, o.matrix);
      const full = Boolean(it.data) && i !== open;
      o.position.set(x, y + PLINTH.h + 0.1 + FACE.h / 2, z + 0.05);
      o.scale.set(full ? FACE.w + 0.14 : 0, full ? FACE.h + 0.14 : 0, full ? 0.14 : 0);
      o.updateMatrix();
      frames.current!.setMatrixAt(i, o.matrix);
    });
    for (const m of [plinths.current!, frames.current!]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [items, open]);
  const shown = useRef(0);
  const opened = open >= 0 ? items[open] : null;
  useEffect(() => {
    shown.current = 0;
  }, [picked]);
  useFrame((_, raw) => {
    const i = items.findIndex((it) => it.chapterId === (hovered ?? picked));
    const e = edge.current!;
    e.visible = i >= 0 && reach;
    if (i >= 0) {
      const [x, y, z] = placeAt(i);
      e.position.set(x, y + 0.02, z + DEPTH / 2 + 0.09);
    }
    if (!show.current || open < 0) return;
    // out of its place, over the heads of the hills, up to the visitor
    shown.current = stageBridge.motionReduced() ? 1 : Math.min(1, shown.current + Math.min(raw, 0.05) / 0.85);
    const k = 1 - (1 - shown.current) ** 3;
    const [x, y, z] = placeAt(open);
    show.current.position.set(x + (SHOWN[0] - x) * k, y + (SHOWN[1] - y) * k + Math.sin(k * Math.PI) * 0.7, z + (SHOWN[2] - z) * k);
    show.current.scale.setScalar(0.78 + 1.12 * k);
    show.current.rotation.y = (1 - k) * 0.5;
  });
  const stop = (fn: () => void) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    fn();
  };
  const { w, h, y, z } = SHELF;
  return (
    <group>
      <Forged name="cabinet" make={forgeCabinet} cast={false} />
      {Array.from({ length: ROWS }, (_, r) => (
        <mesh key={r} position={[0, y + r * RH + RH / 2 - 0.08, z - DEPTH / 2 + 0.015]} material={washMaterial()} raycast={() => undefined}><planeGeometry args={[w, RH - 0.16]} /></mesh>
      ))}
      <instancedMesh ref={plinths} args={[undefined, material('walnut', '#c9b8ab'), items.length]} receiveShadow raycast={() => undefined}><boxGeometry /></instancedMesh>
      <instancedMesh ref={frames} args={[undefined, material('brass'), items.length]} raycast={() => undefined}><boxGeometry /></instancedMesh>
      {own.length ? <mesh geometry={faces} raycast={() => undefined}><meshBasicMaterial map={sheet} toneMapped={false} /></mesh> : null}
      <mesh geometry={names} raycast={() => undefined}><meshBasicMaterial map={sheet} transparent depthWrite={false} toneMapped={false} /></mesh>
      <mesh ref={edge} material={lamp('#ffd27a', 2)} visible={false} raycast={() => undefined}><boxGeometry args={[CW - 0.2, 0.05, 0.03]} /></mesh>
      {opened ? (
        <group ref={show}>
          <Keepsake key={opened.chapterId} kind={opened.kind} data={opened.data} name={opened.name} position={[0, 0, 0]} />
        </group>
      ) : null}
      {reach ? items.map((it, i) => {
        const [x, py, pz] = placeAt(i);
        return (
          <mesh
            key={it.chapterId}
            visible={false}
            position={[x, py + RH / 2 - 0.1, pz + 0.3]}
            onPointerOver={stop(() => {
              onHover(it.chapterId);
              document.body.style.cursor = 'pointer';
              sfx('hover');
            })}
            onPointerOut={() => {
              onHover(null);
              document.body.style.cursor = '';
            }}
            onClick={(e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              onPick(picked === it.chapterId ? null : it.chapterId);
            }}
          >
            <boxGeometry args={[CW - 0.1, RH - 0.2, DEPTH]} />
          </mesh>
        );
      }) : (
        <mesh
          visible={false}
          position={[0, y + h / 2, z]}
          onPointerOver={stop(() => void (document.body.style.cursor = 'pointer'))}
          onPointerOut={() => void (document.body.style.cursor = '')}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            document.body.style.cursor = '';
            onPick(null);
          }}
        >
          <boxGeometry args={[w + 0.6, h, DEPTH]} />
        </mesh>
      )}
    </group>
  );
}
