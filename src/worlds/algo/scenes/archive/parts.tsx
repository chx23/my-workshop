import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { sfx } from '../../../../platform/audio/sfx.ts';

/** Fittings shared by the four rooms of the archive. */

export const INK = '#1d1208';
export const IVORY = '#e9dfc6';
export const AMBER = '#f5c451';
export const GOOD = '#8fd19a';
export const BAD = '#ff7a68';

export type At = readonly [x: number, y: number, z: number, ry?: number, rx?: number, rz?: number];

/** Many equal blocks in one draw call. `tints` colours them one by one. */
export function Rows({ at, size, mat, tint, tints, bevel = 0.03, cast = true }: { at: readonly At[]; size: V3; mat: MaterialName; tint?: string; tints?: readonly string[]; bevel?: number; cast?: boolean }) {
  return <Copies at={at} geometry={blockGeometry(size[0], size[1], size[2], bevel)} mat={material(mat, tint)} tints={tints} cast={cast} />;
}

export function Copies({ at, geometry, mat, tints, cast = true }: { at: readonly At[]; geometry: THREE.BufferGeometry; mat: THREE.Material; tints?: readonly string[]; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c = new THREE.Color();
    at.forEach(([x, y, z, ry = 0, rx = 0, rz = 0], i) => {
      mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one));
      if (tints) mesh.setColorAt(i, c.set(tints[i % tints.length]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [at, tints]);
  return <instancedMesh key={at.length} ref={ref} args={[geometry, mat, at.length]} castShadow={cast} receiveShadow />;
}

/** An invisible box that is easier to hit than the thing it stands for. */
export function HitBox({ size, position, ...on }: { size: V3; position?: V3 } & Partial<Record<'onPointerDown' | 'onPointerOver' | 'onPointerOut' | 'onClick', (e: ThreeEvent<PointerEvent> & ThreeEvent<MouseEvent>) => void>>) {
  return (
    <mesh visible={false} position={position ? [...position] : undefined} {...on}>
      <boxGeometry args={[...size]} />
    </mesh>
  );
}

/** Click handler for things that are pressed, not dragged. */
export const press = (active: boolean, run: () => void) =>
  active
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta < 7) run();
      }
    : undefined;

/** Moves its children to `at` with some weight; the first frame is already in place. */
export function Glide({ at, rotation, scale = 1, rate = 9, hop = 0, children }: { at: V3; rotation?: V3; scale?: number; rate?: number; /** Rise on the way, in units per unit travelled. */ hop?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const first = useRef(true);
  useFrame((_, dt) => {
    const g = ref.current!;
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-rate * Math.min(dt, 0.05));
    first.current = false;
    const far = hop ? Math.hypot(at[0] - g.position.x, at[2] - g.position.z) : 0;
    g.position.x += (at[0] - g.position.x) * k;
    g.position.z += (at[2] - g.position.z) * k;
    g.position.y += (at[1] + Math.min(2.4, far * hop) - g.position.y) * k;
    if (rotation) {
      g.rotation.x += (rotation[0] - g.rotation.x) * k;
      g.rotation.y += (rotation[1] - g.rotation.y) * k;
      g.rotation.z += (rotation[2] - g.rotation.z) * k;
    }
    g.scale.setScalar(g.scale.x + (scale - g.scale.x) * k);
  });
  return <group ref={ref}>{children}</group>;
}

/* ---------------- lettering ---------------- */

/** Breaks Chinese and code into lines that fit; words of letters and digits stay whole. */
export function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.match(/[A-Za-z0-9_.,[\]()₀-₉⁰-⁹]+|[\s\S]/g) ?? []) {
    if (word === '\n' || (line && c.measureText(line + word).width > width && !'，。、：；？！）」'.includes(word))) {
      out.push(line);
      line = word === '\n' || word === ' ' ? '' : word;
    } else line += word;
  }
  if (line) out.push(line);
  return out;
}

/** A sheet of ivory paper with running text. `size` is the letter height in scene units. */
export function Sheet({ width, height, position, rotation, text, size = 0.19, color = INK, ground = '#dccfae', weight = 700, stamp }: { width: number; height: number; position?: V3; rotation?: V3; text: string; size?: number; color?: string; ground?: string; weight?: number; stamp?: { readonly text: string; readonly color: string } | null }) {
  const px = 150;
  return (
    <Painting
      width={width}
      height={height}
      px={px}
      position={position}
      rotation={rotation}
      text={text + (stamp?.text ?? '')}
      deps={[text, stamp?.text, ground]}
      draw={(c, w, h) => {
        c.fillStyle = ground;
        c.fillRect(0, 0, w, h);
        c.font = uiFont(size * px, weight);
        c.fillStyle = color;
        c.textBaseline = 'middle';
        const pad = size * px * 0.55;
        const lines = wrap(c, text, w - 2 * pad - (stamp ? h * 0.72 : 0));
        const step = Math.min(size * px * 1.4, (h - pad) / lines.length);
        const top = (h - step * (lines.length - 1)) / 2;
        lines.forEach((l, i) => c.fillText(l, pad, top + i * step));
        if (!stamp) return;
        c.translate(w - h * 0.42, h * 0.5);
        c.rotate(-0.2);
        c.globalAlpha = 0.86;
        c.strokeStyle = c.fillStyle = stamp.color;
        c.lineWidth = 9;
        c.beginPath();
        c.arc(0, 0, h * 0.33, 0, 7);
        c.stroke();
        c.textAlign = 'center';
        c.font = uiFont(h * (stamp.text.length > 1 ? 0.24 : 0.38), 700);
        c.fillText(stamp.text, 0, h * 0.02);
      }}
    />
  );
}

/** A brass plate with engraved words. */
export function Plate({ text, width, height = 0.34, position, rotation, tint = '#c9a364', color = INK, mono = false }: { text: string; width?: number; height?: number; position?: V3; rotation?: V3; tint?: string; color?: string; mono?: boolean }) {
  const run = [...text].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 0.74 : 0.46), 0);
  const w = width ?? Math.max(0.6, (run + 0.7) * height);
  // words that would run off the plate are cut smaller
  const letter = Math.min(height * 0.82, ((w - 0.2) / run) * 0.98);
  return (
    <group position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="brass" tint={tint} size={[w, height, 0.05]} bevel={0.02} cast={false} />
      {run < 17 ? <Engraving text={text} height={letter} color={color} weight={700} mono={mono} position={[0, 0, 0.03]} /> : <Sentence text={text} width={w} height={height} color={color} />}
    </group>
  );
}

const NOWHERE = new THREE.Plane();
/** A thing that may not be moved yet says why, and holds the camera: the pull was not meant to turn the room. */
export function useRefusal(live: boolean) {
  const start = useBenchDrag(live);
  return (e: ThreeEvent<PointerEvent>, say: () => void) => {
    start(e, { plane: NOWHERE, move() {}, finish() {} });
    say();
  };
}

/** The one plate of a lever that goes back and forth: pressing it anywhere throws the lever across. */
export function LeverPlate({ text, height, position, rotation, tint, live, onPress }: { text: string; height: number; position: V3; rotation: V3; tint?: string; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[...position]}>
      <Plate text={text} height={height} rotation={rotation} tint={hot ? '#ffe2a0' : tint} />
      {/* in front of the lever's own hit box, which would take the left half of the plate for "stay" */}
      <group {...handlers} onPointerDown={live ? (e: ThreeEvent<PointerEvent>) => e.stopPropagation() : undefined} onClick={press(live, () => (sfx('relay'), onPress()))}>
        <HitBox size={[2.0, 0.5, 0.6]} position={[0, 0.16, 0.12]} />
      </group>
    </group>
  );
}

/** A whole sentence on a plate: longer than one engraving can hold, so it is measured and fitted. */
function Sentence({ text, width, height, color }: { text: string; width: number; height: number; color: string }) {
  return (
    <Painting
      width={width}
      height={height}
      px={200}
      position={[0, 0, 0.03]}
      transparent
      text={text}
      deps={[text, color]}
      draw={(c, w, h) => {
        c.font = uiFont(100, 700);
        const px = Math.min(h * 0.62, (100 * (w - 40)) / c.measureText(text).width);
        c.font = uiFont(px, 700);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = color;
        c.fillText(text, w / 2, h * 0.53);
      }}
    />
  );
}

/* ---------------- number wheels ---------------- */

let strip: THREE.CanvasTexture | null = null;
/** 0…9 round a wheel. One texture for every counter and lock in the building. */
function digitStrip() {
  if (strip) return strip;
  const el = document.createElement('canvas');
  el.width = 1280;
  el.height = 128;
  const c = el.getContext('2d')!;
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  const paint = () => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 1280, 128);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let d = 0; d < 10; d += 1) {
      c.save();
      // the strip runs round the wheel, so digits stand on their side in it
      c.translate(d * 128 + 64, 64);
      c.rotate(Math.PI / 2);
      c.fillStyle = '#120b05';
      c.font = codeFont(118, 700);
      c.fillText(String(d), 0, 6);
      c.restore();
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.fillRect(d * 128 - 1, 0, 2, 128);
    }
    t.needsUpdate = true;
  };
  paint();
  void document.fonts?.load(codeFont(118, 700), '0123456789').then(paint);
  strip = t;
  return t;
}
const wheelGeometry = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
const wheelInks = new Map<string, THREE.MeshStandardMaterial>();
const wheelInk = (tint: string) => {
  let m = wheelInks.get(tint);
  if (!m) wheelInks.set(tint, (m = new THREE.MeshStandardMaterial({ map: digitStrip(), color: tint, roughness: 0.5, metalness: 0 })));
  return m;
};

/** Turn of a wheel about x that brings digit `d` to the front (+z). */
const angleOf = (d: number) => (d * Math.PI * 2) / 10;

/** One printed wheel. It turns the short way, past its stop and back. */
export function Wheel({ digit, radius = 0.44, width = 0.3, tint = '#f0e7d2', position }: { digit: number; radius?: number; width?: number; tint?: string; position?: V3 }) {
  const ref = useRef<THREE.Group>(null);
  const turns = useRef(digit);
  const last = useRef(digit);
  if (digit !== last.current) {
    let d = (digit - last.current) % 10;
    if (d > 5) d -= 10;
    if (d < -5) d += 10;
    turns.current += d;
    last.current = digit;
  }
  const a = useSpring(angleOf(turns.current), 190, 20);
  useFrame(() => {
    ref.current!.rotation.x = a.current;
  });
  return (
    <group position={position ? [...position] : undefined}>
      <group ref={ref}>
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh geometry={wheelGeometry} material={wheelInk(tint)} rotation={[0, OFFSET, 0]} scale={[radius, width, radius]} castShadow />
        </group>
      </group>
    </group>
  );
}
// digit 0 of the strip starts at the cylinder's seam; a tenth of a turn is one digit
const OFFSET = -Math.PI / 10;

/** A row of wheels behind a brass-framed slot. */
export function Counter({ value, digits = 3, position, rotation, scale = 1, label, tint }: { value: number; digits?: number; position?: V3; rotation?: V3; scale?: number; label?: string; tint?: string }) {
  const w = digits * 0.36 + 0.16;
  const text = String(Math.max(0, Math.min(10 ** digits - 1, Math.round(value)))).padStart(digits, '0');
  return (
    <group position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined} scale={scale}>
      <Block mat="blackSteel" size={[w + 0.24, 0.74, 0.5]} position={[0, 0, -0.27]} bevel={0.06} />
      {[...text].map((d, i) => (
        <Wheel key={i} digit={Number(d)} tint={tint} position={[(i - (digits - 1) / 2) * 0.36, 0, -0.32]} />
      ))}
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[w + 0.24, 0.18, 0.12]} position={[0, s * 0.29, 0.1]} bevel={0.03} />
      ))}
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.12, 0.6, 0.12]} position={[(s * (w + 0.12)) / 2, 0, 0.1]} bevel={0.03} />
      ))}
      {label ? (
        <group position={[0, 0.56, 0.06]}>
          <Block mat="blackSteel" size={[Math.max(w + 0.24, label.length * 0.31 + 0.2), 0.38, 0.08]} bevel={0.03} cast={false} />
          <Engraving text={label} height={0.345} color="#f6e6bf" glow position={[0, 0, 0.045]} />
        </group>
      ) : null}
    </group>
  );
}

/* ---------------- furniture ---------------- */

const shadeGeometry = new THREE.LatheGeometry([[0.12, 0.34], [0.2, 0.33], [0.62, 0.05], [0.66, 0], [0.62, 0.02], [0.2, 0.28]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdf9c').multiplyScalar(1.5), toneMapped: false });
/** The reading lamp: brass stem, green glass shade. Its light is the room's own. */
export function Lamp({ position, rotation, scale = 1 }: { position: V3; rotation?: V3; scale?: number }) {
  const shade = useMemo(() => {
    const m = material('enamel', '#1f6a4a') as THREE.MeshPhysicalMaterial;
    return m;
  }, []);
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={scale}>
      <mesh material={material('brass')} position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.44, 0.12, 40]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, 1.7, 16]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.2, 0]} castShadow>
        <sphereGeometry args={[0.13, 20, 14]} />
      </mesh>
      <group position={[0, 1.6, 0]} scale={[1.35, 1.15, 1]}>
        <mesh geometry={shadeGeometry} material={shade} castShadow />
        <mesh material={bulb} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.52, 28]} />
        </mesh>
      </group>
      <mesh material={material('brass')} position={[0, 2.0, 0]}>
        <sphereGeometry args={[0.07, 16, 12]} />
      </mesh>
    </group>
  );
}

const pane = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3d8').multiplyScalar(2.6), toneMapped: true, fog: false });
let sky: THREE.CanvasTexture | null = null;
/** Hazy afternoon behind old glass: bright low, a hint of trees at the bottom. */
function outside() {
  if (sky) return sky;
  const el = document.createElement('canvas');
  el.width = 256;
  el.height = 512;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#d8e6ee');
  g.addColorStop(0.5, '#fbeccb');
  g.addColorStop(1, '#ffdf9f');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 512);
  let s = 5;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 240; i += 1) {
    const y = 512 - r() ** 2 * 190;
    c.fillStyle = `rgba(${170 + r() * 50},${170 + r() * 40},${100 + r() * 30},${0.03 + r() * 0.06})`;
    c.beginPath();
    c.arc(r() * 256, y, 8 + r() * 26, 0, 7);
    c.fill();
  }
  sky = new THREE.CanvasTexture(el);
  sky.colorSpace = THREE.SRGBColorSpace;
  return sky;
}

/** A tall window in the far wall: glazing bars, deep oak reveal, a stone sill. */
export function TallWindow({ position, width = 2.6, height = 6.4 }: { position: V3; width?: number; height?: number }) {
  if (!pane.map) {
    pane.map = outside();
    pane.needsUpdate = true;
  }
  const cols = 3;
  const rows = Math.max(2, Math.round(height / 1.25));
  return (
    <group position={[...position]}>
      <mesh material={pane}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {Array.from({ length: cols - 1 }, (_, i) => (
        <Block key={`c${i}`} mat="walnut" tint="#8a6a4c" size={[0.09, height, 0.12]} position={[((i + 1) / cols - 0.5) * width, 0, 0.05]} bevel={0.02} cast={false} />
      ))}
      {Array.from({ length: rows - 1 }, (_, i) => (
        <Block key={`r${i}`} mat="walnut" tint="#8a6a4c" size={[width, 0.09, 0.12]} position={[0, ((i + 1) / rows - 0.5) * height, 0.05]} bevel={0.02} cast={false} />
      ))}
      {[-1, 1].map((s) => (
        <Block key={s} mat="walnut" tint="#7a5a3e" size={[0.28, height + 0.4, 0.7]} position={[s * (width / 2 + 0.14), 0, 0.2]} bevel={0.05} />
      ))}
      <Block mat="ceramic" tint="#cdbf9f" size={[width + 1, 0.2, 0.9]} position={[0, -height / 2 - 0.1, 0.32]} bevel={0.05} />
    </group>
  );
}

/** Seen by the sun, not by the camera. */
const shadeOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/**
 * The window the sun comes through stands out of the picture, on the light's own path: its bars
 * lay real bands of light and shade across the table.
 */
export function SunWindow({ position, look }: { position: V3; look: V3 }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => ref.current!.lookAt(...look), [look]);
  return (
    <group ref={ref} position={[...position]}>
      {[-11.5, -5.6, 0, 5.6, 11.5].map((x) => (
        <mesh key={x} position={[x, 0, 0]} material={shadeOnly} castShadow>
          <boxGeometry args={[Math.abs(x) > 9 ? 6 : 0.62, 24, 0.1]} />
        </mesh>
      ))}
      {[-9, -3.4, 2.2, 9].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={shadeOnly} castShadow>
          <boxGeometry args={[24, Math.abs(y) > 8 ? 5 : 0.3, 0.1]} />
        </mesh>
      ))}
    </group>
  );
}

let beamMap: THREE.CanvasTexture | null = null;
function beamTexture() {
  if (beamMap) return beamMap;
  const el = document.createElement('canvas');
  el.width = 64;
  el.height = 256;
  const c = el.getContext('2d')!;
  const img = c.createImageData(64, 256);
  for (let y = 0; y < 256; y += 1)
    for (let x = 0; x < 64; x += 1) {
      const across = Math.sin((Math.PI * (x + 0.5)) / 64) ** 1.4;
      const along = Math.min(1, y / 30) * (1 - y / 256) ** 1.2;
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = 255 * across * along;
    }
  c.putImageData(img, 0, 0);
  beamMap = new THREE.CanvasTexture(el);
  return beamMap;
}
const beamMaterial = new THREE.MeshBasicMaterial({ color: '#ffdf9f', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
/** Dust in the sun: one soft sheet of light from `from` down to `to`. */
export function Beam({ from, to, width = 2 }: { from: V3; to: V3; width?: number }) {
  if (!beamMaterial.map) {
    beamMaterial.map = beamTexture();
    beamMaterial.needsUpdate = true;
  }
  const { mid, len, angle } = useMemo(() => {
    const d = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    return { mid: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2] as V3, len: d.length(), angle: Math.atan2(d.x, -d.y) };
  }, [from, to]);
  return (
    <mesh position={[...mid]} rotation={[0, 0, angle]} material={beamMaterial} raycast={() => null} renderOrder={5}>
      <planeGeometry args={[width, len]} />
    </mesh>
  );
}

/** A chest that lifts a keepsake to where it can be seen. It takes the place and size of the keepsake. */
export function Stand({ position: [x, y, z], rotation, scale }: { position: V3; rotation: V3; scale: number }) {
  const w = 2.9 * scale;
  const d = 1.3 * scale;
  return (
    <group position={[x, 0, z]} rotation={[...rotation]}>
      <Block mat="walnut" tint="#a08468" size={[w, y - 0.12, d - 0.12]} position={[0, (y - 0.12) / 2, 0]} bevel={0.07} />
      <Block mat="walnut" tint="#8d6f52" size={[w + 0.2, 0.12, d + 0.06]} position={[0, y - 0.06, 0]} bevel={0.04} />
    </group>
  );
}

/* ---------------- letters and numbers that are things ---------------- */

/** A block with a sign on its face: letters, addresses, answers. */
export function Tile({ text, size = 0.56, width = size, tint = IVORY, ink = INK, mono = true, letter }: { text: string; size?: number; width?: number; tint?: string; ink?: string; mono?: boolean; letter?: number }) {
  return (
    <group>
      <Block mat="ceramic" tint={tint} size={[width, size, 0.2]} bevel={0.06} />
      <Engraving text={text} height={letter ?? size * (text.length > 3 ? 0.5 : 0.72)} color={ink} weight={700} mono={mono} position={[0, 0, 0.105]} />
    </group>
  );
}

/** A key that is pressed: used for choices, page numbers and small commands. */
export function Key({ position, rotation, width, height = 0.44, text, on = false, live, tint, onPress, size }: { position: V3; rotation?: V3; width: number; height?: number; text: string; on?: boolean; live: boolean; tint?: string; onPress: () => void; size?: number }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const z = useSpring(on ? -0.03 : hot ? 0.1 : 0.05, 420, 26);
  useFrame(() => {
    ref.current!.position.z = z.current;
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[width + 0.06, height + 0.06, 0.06]} position={[0, 0, -0.03]} bevel={0.03} cast={false} />
      <group ref={ref} {...handlers} onClick={press(live, () => (sfx('press'), onPress()))}>
        <Block mat="ceramic" tint={on ? '#f0bd4c' : hot ? '#fff3d6' : tint ?? '#d9ccab'} size={[width, height, 0.14]} bevel={0.05} />
        <Engraving text={text} height={size ?? Math.min(0.32, height * 0.72)} color={INK} weight={700} position={[0, 0, 0.075]} />
      </group>
    </group>
  );
}

/** Plays a sound when `value` changes, but not when the room is first entered. */
export function useChime(value: unknown, play: () => void) {
  const first = useRef(true);
  const run = useRef(play);
  run.current = play;
  useEffect(() => {
    if (first.current) first.current = false;
    else run.current();
  }, [value]);
}
