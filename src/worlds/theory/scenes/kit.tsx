import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { CANVAS_CODE, CANVAS_UI, drawWithFonts } from '../../../platform/three/canvasText.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';

/** Small parts the attic and the vault share. */

/* ---------------- cached print ---------------- */

const PX = 96;
interface Sort {
  readonly geometry: THREE.PlaneGeometry;
  readonly material: THREE.Material;
}
const sheets = new Map<string, { texture: THREE.CanvasTexture; ratio: number }>();
const sorts = new Map<string, Sort>();

function sheetFor(text: string, mono: boolean, weight: number) {
  const key = `${mono}${weight}${text}`;
  let s = sheets.get(key);
  if (s) return s;
  const el = document.createElement('canvas');
  const c = el.getContext('2d')!;
  const font = `${weight} ${PX * 0.74}px ${mono ? CANVAS_CODE : CANVAS_UI}`;
  c.font = font;
  el.width = Math.ceil(c.measureText(text).width * 1.08 + PX * 0.24);
  el.height = PX;
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    c.clearRect(0, 0, el.width, el.height);
    c.font = font;
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, el.width / 2, PX * 0.53);
  };
  drawWithFonts([font], text, draw, texture);
  sheets.set(key, (s = { texture, ratio: el.width / PX }));
  return s;
}

/** Like Engraving, for a small vocabulary that comes back again and again: every sort is cast once and kept. */
export function Print({ text, height, color = '#1a1208', position, rotation, mono = false, weight = 600, glow = false, align = 'center', opacity = 1 }: {
  text: string;
  height: number;
  color?: string;
  position?: V3;
  rotation?: V3;
  mono?: boolean;
  weight?: number;
  glow?: boolean;
  align?: 'left' | 'center' | 'right';
  opacity?: number;
}) {
  const key = `${mono}${weight}${glow}${color}${opacity}|${height.toFixed(3)}|${text}`;
  let s = sorts.get(key);
  const sheet = sheetFor(text, mono, weight);
  if (!s) {
    const common = { map: sheet.texture, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 };
    s = {
      geometry: new THREE.PlaneGeometry(sheet.ratio * height, height),
      material: glow ? new THREE.MeshBasicMaterial({ ...common, toneMapped: false }) : new THREE.MeshStandardMaterial({ ...common, roughness: 0.7, metalness: 0 }),
    };
    sorts.set(key, s);
  }
  const w = sheet.ratio * height;
  const dx = align === 'center' ? 0 : align === 'left' ? w / 2 : -w / 2;
  return (
    <group position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined}>
      <mesh geometry={s.geometry} material={s.material} position={[dx, 0, 0]} renderOrder={2} />
    </group>
  );
}

const inks = new Map<string, THREE.MeshStandardMaterial>();
/** Dull enamel: lettering on it stays readable whatever lamp hangs above. */
function dull(color: string) {
  let m = inks.get(color);
  if (!m) inks.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, envMapIntensity: 0.3 })));
  return m;
}

/** A small enamel plate with one line of text in a brass rim. Faces +z. */
export function Plate({ text, position, rotation, width, height = 0.36, mat = 'enamel', tint = mat === 'enamel' ? '#14201f' : undefined, color = '#f3e0b4', size = height * 0.8, mono = false, glow = true, align = 'center' }: {
  text: string;
  position?: V3;
  rotation?: V3;
  width: number;
  height?: number;
  mat?: MaterialName;
  tint?: string;
  color?: string;
  size?: number;
  mono?: boolean;
  glow?: boolean;
  align?: 'left' | 'center';
}) {
  return (
    <group position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined}>
      {mat === 'enamel' ? <Block mat="brass" size={[width + 0.08, height + 0.08, 0.05]} position={[0, 0, -0.045]} bevel={0.018} cast={false} /> : null}
      {mat === 'enamel' ? <mesh geometry={blockGeometry(width, height, 0.05, 0.018)} material={dull(tint!)} position={[0, 0, -0.025]} receiveShadow /> : <Block mat={mat} tint={tint} size={[width, height, 0.05]} position={[0, 0, -0.025]} bevel={0.018} cast={false} />}
      <Print text={text} height={size} color={color} mono={mono} glow={glow} align={align} position={[align === 'left' ? -width / 2 + 0.06 : 0, 0, 0.004]} />
    </group>
  );
}

/* ---------------- instanced joinery ---------------- */

export interface Piece {
  readonly at: V3;
  readonly turn?: V3;
  readonly size?: V3;
  readonly tint?: THREE.Color;
}

/** Many blocks of one material in a single call. A piece may be stretched; bevels stretch with it. */
export function Pieces({ pieces, size, mat, tint, bevel = 0.03, cast = true }: { pieces: readonly Piece[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    pieces.forEach((x, i) => {
      s.set(1, 1, 1);
      if (x.size) s.set(x.size[0] / size[0], x.size[1] / size[1], x.size[2] / size[2]);
      mesh.setMatrixAt(i, m.compose(p.set(...x.at), q.setFromEuler(e.set(...(x.turn ?? ([0, 0, 0] as const)))), s));
      if (x.tint) mesh.setColorAt(i, x.tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pieces, size]);
  return <instancedMesh key={pieces.length} ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), pieces.length]} castShadow={cast} receiveShadow />;
}

/* ---------------- lamps ---------------- */

const lens = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
const bezel = new THREE.TorusGeometry(1.12, 0.16, 12, 36);

/** A jewelled signal lamp in a brass bezel. Faces +z. */
export function Jewel({ position, rotation, radius = 0.2, color, on, dim = 0.02 }: { position: V3; rotation?: V3; radius?: number; color: string; on: boolean | number; dim?: number }) {
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const k = useSpring(Number(on), 240, 20);
  const base = useMemo(() => new THREE.Color(color), [color]);
  useFrame(() => {
    const lit = Math.max(0, k.current);
    mat.current!.emissiveIntensity = dim + lit * 1.9;
    mat.current!.color.copy(base).multiplyScalar(0.12 + 0.88 * Math.min(1, lit));
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={radius}>
      <mesh geometry={bezel} material={material('brass')} />
      <mesh geometry={lens} scale={[1, 1, 0.62]}>
        <meshPhysicalMaterial ref={mat} emissive={color} emissiveIntensity={dim} roughness={0.22} clearcoat={1} />
      </mesh>
    </group>
  );
}

/* ---------------- thumb wheel ---------------- */

/** The number of steps from `from` to an option showing `to`, the short way round. */
export function shortWay(from: number, to: number, count: number): number {
  const d = (((to - from) % count) + count) % count;
  return d > count / 2 ? d - count : d;
}

/**
 * Options printed round a drum behind a window. Drag it up or down, or click for the next one.
 * Reads along +x, faces +z.
 */
export function Reel({ position, rotation, options, value, width, size = 0.5, disabled = false, mono = false, color = '#1d1206', onChange, children }: {
  position: V3;
  rotation?: V3;
  options: readonly { readonly value: string; readonly text: string }[];
  /** Empty: nothing chosen yet, the drum shows its blank side. */
  value: string;
  width: number;
  size?: number;
  disabled?: boolean;
  mono?: boolean;
  color?: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const drum = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'ns-resize');
  const start = useBenchDrag(!disabled);
  const n = options.length;
  const faces = n * Math.max(1, Math.ceil(5 / n));
  const R = size / 2 / Math.tan(Math.PI / faces);
  const index = options.findIndex((o) => o.value === value);
  // whole faces turned so far; keeps the drum from running back through every option
  const turned = useRef(Math.max(0, index));
  if (index >= 0) turned.current += shortWay(turned.current, index, n);
  const angle = useSpring((turned.current * Math.PI * 2) / faces, 210, 19);
  useFrame(() => {
    drum.current!.rotation.x = angle.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), e.point);
    const local = new THREE.Vector3();
    let from: number | null = null;
    let sent = 0;
    const first = Math.max(0, index);
    start(e, {
      plane,
      move(p) {
        const y = g.worldToLocal(local.copy(p)).y;
        from ??= y;
        const steps = Math.round((y - from) / (size * 0.62));
        if (steps === sent) return;
        sent = steps;
        sfx('tick', { gain: 0.6 });
        onChange(options[(((first - steps) % n) + n) % n].value);
      },
      finish(commit) {
        if (!commit || sent !== 0) return;
        sfx('tick', { gain: 0.6 });
        onChange(options[index < 0 ? 0 : (index + 1) % n].value);
      },
    });
  };
  const lip = size * 0.34;
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[width + 0.18, size * 1.9, R * 0.6]} position={[0, 0, -R * 0.72]} bevel={0.04} />
      <group ref={drum} position={[0, 0, -R]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={material('ceramic', hot ? '#d8caa6' : '#b9ae95')} castShadow>
          <cylinderGeometry args={[R, R, width, faces * 4]} />
        </mesh>
        {Array.from({ length: faces }, (_, i) => {
          const a = (i / faces) * Math.PI * 2;
          return (
            <group key={i} rotation={[-a, 0, 0]}>
              {index >= 0 ? <Print text={options[i % n].text} height={size * 0.86} mono={mono} weight={700} color={color} position={[0, 0, R + 0.004]} /> : null}
            </group>
          );
        })}
      </group>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="brass" tint={hot ? '#efc67c' : undefined} size={[width + 0.2, lip, 0.12]} position={[0, s * (size / 2 + lip / 2 + 0.03), 0.03]} rotation={[s * 0.5, 0, 0]} bevel={0.03} />
          <Block mat="brass" size={[0.07, size * 1.5, 0.16]} position={[s * (width / 2 + 0.07), 0, -0.02]} bevel={0.02} />
        </group>
      ))}
      <mesh visible={false} position={[0, 0, 0.05]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[width + 0.24, size * 2, 0.3]} />
      </mesh>
      {children}
    </group>
  );
}

/* ---------------- pressing things ---------------- */

/** Anything that is pressed rather than dragged: light under the pointer, a sound, no accidental clicks after an orbit. */
export function Press({ onPress, disabled = false, sound = 'press', children, reach, reachAt = [0, 0, 0] }: {
  onPress: () => void;
  disabled?: boolean;
  sound?: 'press' | 'relay' | 'tick' | 'toggle';
  children: (hot: boolean) => ReactNode;
  /** Size of the invisible box that also counts, for thin things. */
  reach?: V3;
  reachAt?: V3;
}) {
  const { hot, handlers } = useHot(!disabled);
  return (
    <group
      {...handlers}
      onClick={
        disabled
          ? undefined
          : (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 6) return;
              sfx(sound);
              onPress();
            }
      }
    >
      {children(hot)}
      {reach ? (
        <mesh visible={false} position={[...reachAt]}>
          <boxGeometry args={[...reach]} />
        </mesh>
      ) : null}
    </group>
  );
}

/** A crank with six notches to the turn: forward is one step, backward takes it back, a plain click is one step too. */
export function useNotches(onStep: () => void, onBack: () => void) {
  const notch = Math.PI / 3;
  const turned = useRef(0);
  const moved = useRef(0);
  const [angle, setAngle] = useState(0);
  const turn = (d: number) => {
    moved.current += Math.abs(d);
    setAngle((a) => a + d);
    turned.current += d;
    if (turned.current > notch) {
      turned.current -= notch;
      onStep();
    } else if (turned.current < -notch) {
      turned.current += notch;
      onBack();
    }
  };
  const release = () => {
    if (moved.current < 0.08) {
      setAngle((a) => a + notch);
      onStep();
    }
    moved.current = 0;
  };
  return { angle, turn, release };
}

/** Geometry made once for a component and freed with it. */
export function useGeometry<T extends THREE.BufferGeometry>(make: () => T, deps: readonly unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const g = useMemo(make, deps);
  useLayoutEffect(() => () => g.dispose(), [g]);
  return g;
}
