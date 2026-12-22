import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { CANVAS_CODE } from '../../../platform/three/canvasText.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Painting } from '../../../platform/three/kit/Painting.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { endOf, type Op } from '../engine/drive.ts';
import type { Run } from '../model.ts';
import { clock } from './clock.ts';

/** Where the time goes: moving the arm, waiting for the sector, reading it. */
export const HUES = { seek: '#ff9d4d', wait: '#59b8ff', transfer: '#7cf0b0' } as const;
export const TINT = { title: '#eaf4fa', text: '#c4d6e1', faint: '#8fa6b4', good: '#7cf0b0', bad: '#ff8a78', gold: '#ffc65a' } as const;

/** A thin instrument screen on an arm. `paint` draws on it in scene units, from the top left. */
export function Monitor({ position, rotation, width, height, text, paint, deps, children }: {
  position: V3;
  rotation?: V3;
  width: number;
  height: number;
  text: string;
  paint: (pen: Pen, width: number, height: number) => void;
  deps: readonly unknown[];
  children?: ReactNode;
}) {
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="aluminium" tint="#7b858d" size={[width + 0.26, height + 0.26, 0.16]} position={[0, 0, -0.11]} bevel={0.07} />
      <Block mat="plastic" tint="#0b1014" size={[width + 0.12, height + 0.12, 0.08]} position={[0, 0, -0.045]} bevel={0.03} cast={false} />
      <Painting lit width={width} height={height} px={150} text={text} deps={[...deps, width, height]} draw={(c, w, h) => {
        c.fillStyle = '#0a1218';
        c.fillRect(0, 0, w, h);
        paint(penOn(c, w / width), width, height);
      }} />
      {children}
      <Block mat="blackSteel" size={[0.5, 0.5, 0.3]} position={[0, -0.2, -0.3]} bevel={0.06} />
      <Block mat="steel" size={[0.22, 5, 0.22]} position={[0, -2.6, -0.42]} bevel={0.06} />
    </group>
  );
}

export interface Pen {
  text(x: number, y: number, value: string, size: number, color?: string, align?: CanvasTextAlign, weight?: number): number;
  box(x: number, y: number, w: number, h: number, color: string, round?: number): void;
}
/** Draws with the units of the scene, so type sizes on a screen can be compared with everything else. */
export function penOn(c: CanvasRenderingContext2D, k: number): Pen {
  c.textBaseline = 'middle';
  return {
    text(x, y, value, size, color = TINT.text, align = 'left', weight = 600) {
      c.font = `${weight} ${size * k}px "Space Grotesk Variable", "Noto Sans SC Variable", "PingFang SC", sans-serif`;
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(value, x * k, y * k);
      return c.measureText(value).width / k;
    },
    box(x, y, w, h, color, round = 0.03) {
      if (w <= 0) return;
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x * k, y * k, w * k, h * k, Math.min(round, w / 2, h / 2) * k);
      c.fill();
    },
  };
}
/** The first line keeps to the left: the corner on the right may lie under the task card. */
export function title(pen: Pen, text: string, note: string): void {
  pen.text(0.5 + pen.text(0.22, 0.42, text, 0.42, TINT.gold, 'left', 700), 0.45, note, 0.28, TINT.text);
}
/** One bar in three colours; returns where it ends. */
export function bar(pen: Pen, x: number, y: number, height: number, perUnit: number, t: { readonly seek: number; readonly wait: number; readonly transfer: number }): number {
  for (const k of ['seek', 'wait', 'transfer'] as const) {
    pen.box(x, y, t[k] * perUnit - 0.012, height, HUES[k], 0.02);
    x += t[k] * perUnit;
  }
  return x;
}
export function legend(pen: Pen, x: number, y: number, size = 0.21): void {
  for (const [k, name] of [['seek', '寻道'], ['wait', '等盘片转'], ['transfer', '读或写']] as const) {
    pen.box(x, y - size * 0.4, size * 0.8, size * 0.8, HUES[k]);
    x += size * 1.15 + pen.text(x + size * 1.15, y, name, size, TINT.text) + 0.26;
  }
}

/** The account while it is still growing: three bars that follow the clock, and the time so far. */
export function LiveBar({ run, part, x, y, height, perUnit, digits, size = 0.24 }: { run: Run | null; part: number; x: number; y: number; height: number; perUnit: number; digits: V3; size?: number }) {
  const bars = useRef<(THREE.Mesh | null)[]>([]);
  const root = useRef<THREE.Group>(null);
  const sums = useMemo(() => {
    const ops = run?.parts[part]?.ops ?? [];
    const at = [{ seek: 0, wait: 0, transfer: 0 }];
    for (const o of ops) {
      const b = at[at.length - 1];
      at.push({ seek: b.seek + o.seek, wait: b.wait + o.wait, transfer: b.transfer + o.transfer });
    }
    return { ops, at };
  }, [run, part]);
  const total = useRef(0);
  useFrame(() => {
    const m = run && clock.film?.run.n === run.n ? clock.moment : null;
    const on = m !== null && m.part === part && m.op >= 0;
    root.current!.visible = on;
    if (!on) return;
    const op: Op = sums.ops[m.op], base = sums.at[m.op], t = Math.min(m.time, endOf(op)) - op.start;
    const now = [base.seek + Math.min(t, op.seek), base.wait + Math.max(0, Math.min(t - op.seek, op.wait)), base.transfer + Math.max(0, t - op.seek - op.wait)];
    let left = x;
    now.forEach((v, i) => {
      const b = bars.current[i]!, w = Math.max(1e-4, v * perUnit - 0.012);
      b.scale.x = w;
      b.position.x = left + w / 2;
      left += v * perUnit;
    });
    total.current = now[0] + now[1] + now[2];
  });
  return (
    <group ref={root} visible={false}>
      {Object.values(HUES).map((hue, i) => (
        <mesh key={hue} ref={(m) => void (bars.current[i] = m)} position={[0, y, 0.012]} raycast={() => undefined}>
          <planeGeometry args={[1, height]} />
          <meshBasicMaterial color={hue} toneMapped={false} />
        </mesh>
      ))}
      <Counter position={digits} size={size} read={() => `${(total.current / 3000).toFixed(1)}`} />
    </group>
  );
}

/** Figures that run. A small canvas of its own, painted at most fifteen times a second. */
export function Counter({ position, size, read, color = TINT.title }: { position: V3; size: number; read: () => string; color?: string }) {
  const { canvas, texture } = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 320;
    el.height = 64;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: el, texture: t };
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const drawn = useRef({ text: '', at: 0 });
  useFrame(() => {
    const text = read(), now = performance.now();
    if (text === drawn.current.text || now - drawn.current.at < 66) return;
    drawn.current = { text, at: now };
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, 320, 64);
    c.font = `600 46px ${CANVAS_CODE}`;
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    c.fillStyle = color;
    c.fillText(text, 314, 35);
    texture.needsUpdate = true;
  });
  return (
    <mesh position={[position[0] - size * 2.5, position[1], position[2]]} raycast={() => undefined}>
      <planeGeometry args={[size * 5, size]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Which part of a run is on the screen right now, or how many there were once it is over. */
export function usePart(run: Run | null): number {
  const [part, setPart] = useState(-1);
  useFrame(() => {
    const m = run && clock.film?.run.n === run.n ? clock.moment : null;
    let next = m ? m.part : -1;
    if (m && run && m.op >= 0 && m.part === run.parts.length - 1) {
      const { ops } = run.parts[m.part];
      if (m.time >= endOf(ops[ops.length - 1])) next += 1;
    }
    if (next !== part) setPart(next);
  });
  return run ? part : -1;
}

/* ---------------- controls on the sloping console ---------------- */

/** How far the console leans towards the person standing at it. */
export const LEAN = 0.34;

export function Console({ position, width, depth, children }: { position: V3; width: number; depth: number; children: ReactNode }) {
  return (
    <group position={[...position]} rotation={[LEAN, 0, 0]}>
      <Block mat="ceramic" tint="#b9c3ca" size={[width, 0.3, depth]} position={[0, -0.17, 0]} bevel={0.1} />
      <Block mat="plastic" tint="#1b232a" size={[width - 0.2, 0.06, depth - 0.2]} position={[0, 0, 0]} bevel={0.03} cast={false} />
      <Block mat="ceramic" tint="#8f9aa2" size={[width - 0.5, 1.5, 0.3]} position={[0, -0.9, -depth / 2 + 0.3]} rotation={[-LEAN, 0, 0]} bevel={0.05} />
      <group position={[0, 0.03, 0]}>{children}</group>
    </group>
  );
}

/** A lit strip of words on the console. */
export function Plate({ text, position, width, height = 0.3, color = TINT.text }: { text: string; position: V3; width: number; height?: number; color?: string }) {
  return (
    <group position={[...position]} rotation={[-Math.PI / 2 + 0.24, 0, 0]}>
      <Block mat="plastic" tint="#080d11" size={[width, height + 0.12, 0.05]} bevel={0.03} cast={false} />
      <Engraving glow text={text} height={height} weight={600} color={color} position={[0, 0, 0.032]} />
    </group>
  );
}

/** A key as wide as its words. Lit when it is the one that holds. */
export function Key({ position, text, width = 1.4, depth = 0.56, on = false, color = '#59d8ea', disabled = false, onPress }: { position: V3; text: string; width?: number; depth?: number; on?: boolean; color?: string; disabled?: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(!disabled);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down || on ? 1 : 0, 800, 40);
  useFrame(() => {
    cap.current!.position.y = 0.17 - 0.08 * travel.current;
  });
  useEffect(() => {
    if (!down) return;
    const up = () => setDown(false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [down]);
  return (
    <group position={[...position]}>
      <Block mat="plastic" tint="#070b0e" size={[width + 0.12, 0.08, depth + 0.12]} position={[0, 0.03, 0]} bevel={0.03} cast={false} />
      <group
        ref={cap}
        {...handlers}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          if (disabled || e.button !== 0) return;
          e.stopPropagation();
          setDown(true);
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="ceramic" tint={disabled && !on ? '#4d575e' : on ? '#b4bfc5' : hot ? '#bcc7cd' : '#98a3aa'} size={[width, 0.24, depth]} bevel={0.06} />
        <mesh position={[0, 0.0, depth / 2 + 0.004]}>
          <planeGeometry args={[width * 0.8, on ? 0.1 : 0.05]} />
          <meshBasicMaterial color={on ? color : '#4a5a64'} toneMapped={false} />
        </mesh>
        <Engraving glow text={text} height={Math.min(0.4, depth * 0.62)} weight={700} color={disabled && !on ? '#0d1317' : '#05090c'} position={[0, 0.124, 0.01]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/* ---------------- main memory ---------------- */

export interface Tile {
  readonly key: string;
  readonly top: string;
  readonly text: string;
  readonly tint?: string;
  readonly strong?: boolean;
}
const TILE = [1.62, 0.96] as const;
/** A tray for what has been read: the block just fetched, one tile for each record in it. */
export function MemoryTray({ position, tiles, slots, title, children }: { position: V3; tiles: readonly Tile[]; slots: number; title: string; children?: ReactNode }) {
  const width = slots * (TILE[0] + 0.12) + 0.2;
  return (
    <group position={[...position]} rotation={[0.3, 0, 0]}>
      <Block mat="plastic" tint="#12321f" size={[width + 1.7, 0.12, TILE[1] + 0.5]} position={[-0.76, -0.02, 0]} bevel={0.03} />
      <Rows12 width={width + 1.5} z={TILE[1] / 2 + 0.19} x={-0.76} />
      <Engraving glow text={title} height={0.38} weight={600} color="#cfe9d8" position={[-width / 2 - 0.76, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      {Array.from({ length: slots }, (_, i) => (
        <Block key={i} mat="plastic" tint="#0a1c12" size={[TILE[0], 0.05, TILE[1]]} position={[(i - (slots - 1) / 2) * (TILE[0] + 0.12), 0.05, 0]} bevel={0.02} cast={false} />
      ))}
      {tiles.map((t, i) => (
        <RecordTile key={t.key} tile={t} at={[(i - (slots - 1) / 2) * (TILE[0] + 0.12), 0.11, 0]} order={i} />
      ))}
      {children}
    </group>
  );
}
function Rows12({ width, x, z }: { width: number; x: number; z: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.floor(width / 0.14);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i += 1) ref.current!.setMatrixAt(i, m.makeTranslation(x + (i - (n - 1) / 2) * 0.14, 0.045, z));
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [n, x, z]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false}>
      <boxGeometry args={[0.08, 0.02, 0.14]} />
      <meshStandardMaterial color="#d6ac5a" metalness={1} roughness={0.35} />
    </instancedMesh>
  );
}
function RecordTile({ tile, at, order }: { tile: Tile; at: V3; order: number }) {
  const ref = useRef<THREE.Group>(null);
  const drop = useRef(1);
  useFrame((_, dt) => {
    drop.current = stageBridge.motionReduced() ? 0 : Math.max(0, drop.current - Math.min(dt, 0.05) * 2.8);
    const u = Math.min(1, drop.current), k = u * u * (3 - 2 * u);
    ref.current!.position.set(at[0], at[1] + (1.6 + order * 0.35) * k, at[2] - 1.5 * k);
    ref.current!.rotation.x = -0.9 * k;
  });
  return (
    <group ref={ref}>
      <Block mat="ceramic" tint={tile.tint ?? (tile.strong ? '#c99a3c' : '#98a4ac')} size={[TILE[0], 0.07, TILE[1]]} bevel={0.03} />
      <Engraving glow text={tile.top} height={0.34} weight={700} mono color="#05090c" position={[0, 0.037, -0.2]} rotation={[-Math.PI / 2, 0, 0]} />
      <Engraving glow text={tile.text} height={0.4} weight={700} color="#05090c" position={[0, 0.037, 0.2]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}
