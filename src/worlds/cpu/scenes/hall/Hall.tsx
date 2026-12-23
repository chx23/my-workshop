import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { DeskThings, DoorFittings } from './Fittings.tsx';
import { Lamps, Rows } from './parts.tsx';

/**
 * The computer hall: raised floor, ceiling tubes and one long machine. Its cabinet stands at the
 * back with a sloping desk along the whole front. Two generations stand in the same hall: the byte
 * machine in dark green and brass, the sixteen-bit machine in blue steel with an orange line.
 */
export type Skin = 'byte' | 'word';
export const SKINS = {
  byte: { body: '#1f3f35', face: '#17312a', desk: '#1b3a30', trim: 'brass', kick: '#0f1a17' },
  word: { body: '#26414f', face: '#1d333e', desk: '#223a46', trim: 'steel', kick: '#0e161a' },
} as const;
/** Lettering straight on the cabinet or the desk, light on either machine. */
export const PRINT = '#e9dcb8';

export const FACE_Z = 1.0;
export const FACE_TOP = 9.2;
export const DESK_TILT = 0.7;
/** Middle of the sloping desk, and its half length down the slope. */
export const DESK: V3 = [0, 2.28, 2.72];
export const DESK_HALF = 2;
const DESK_TOP = DESK[1] + Math.sin(DESK_TILT) * DESK_HALF;

const TILE = 3;
let tileMap: THREE.CanvasTexture | null = null;
function floorTile() {
  if (tileMap) return tileMap;
  const el = document.createElement('canvas');
  el.width = el.height = 256;
  const c = el.getContext('2d')!;
  const r = rng(12);
  c.fillStyle = '#747a78';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i += 1) {
    const v = 90 + r() * 60;
    c.fillStyle = `rgba(${v},${v + 3},${v},0.35)`;
    c.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 2);
  }
  c.strokeStyle = '#1d2120';
  c.lineWidth = 5;
  c.strokeRect(0, 0, 256, 256);
  tileMap = new THREE.CanvasTexture(el);
  tileMap.colorSpace = THREE.SRGBColorSpace;
  tileMap.anisotropy = 8;
  return tileMap;
}
let tileMaterial: THREE.MeshPhysicalMaterial | null = null;
const vinyl = () => (tileMaterial ??= new THREE.MeshPhysicalMaterial({ map: floorTile(), roughness: 0.46, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.6 }));

function Floor({ x0, x1 }: { x0: number; x1: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const cols = Math.ceil((x1 - x0) / TILE);
  const rows = 8;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const r = rng(31);
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const k = i * rows + j;
        ref.current!.setMatrixAt(k, m.makeTranslation(x0 + (i + 0.5) * TILE, -0.1, -5 + j * TILE));
        ref.current!.setColorAt(k, c.setScalar(0.62 + r() * 0.16));
      }
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [cols, x0]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, cols * rows]} material={vinyl()} receiveShadow>
      <boxGeometry args={[TILE - 0.02, 0.2, TILE - 0.02]} />
    </instancedMesh>
  );
}

const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color('#eaf2ff').multiplyScalar(1.5), toneMapped: false });

/** A row of running lights where the cabinet meets the desk. They count, slowly, like a real program counter. */
function RunningLights({ x0, x1 }: { x0: number; x1: number }) {
  const at = useMemo(() => {
    const out: V3[] = [];
    for (let x = x0 + 0.3; x < x1; x += 0.36) out.push([x, DESK_TOP + 0.26, FACE_Z + 0.02]);
    return out;
  }, [x0, x1]);
  const mesh = useRef<THREE.Group>(null);
  const still = useMemo(() => at.map((_, i) => ((i * 7) % 5 < 2 ? '#ffb45a' : null)), [at]);
  const t = useRef({ next: 0, tick: 0, c: new THREE.Color() });
  useFrame(({ clock }) => {
    if (stageBridge.motionReduced() || clock.elapsedTime < t.current.next) return;
    const lamps = mesh.current!.children[0].children[1] as THREE.InstancedMesh;
    t.current.next = clock.elapsedTime + 0.34;
    t.current.tick += 1;
    const n = t.current.tick;
    for (let i = 0; i < at.length; i += 1) {
      const word = Math.floor(i / 16);
      const value = (n * (1 + (word % 3)) + word * 37) >> (i % 16 < 8 ? 0 : 3);
      const on = (value >> (i % 8)) & 1;
      if (on) t.current.c.set('#ffb45a').multiplyScalar(1.35);
      else t.current.c.set('#33291c');
      lamps.setColorAt(i, t.current.c);
    }
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  });
  return (
    <group ref={mesh}>
      <Lamps at={at} size={0.12} colors={still} dark="#33291c" />
    </group>
  );
}

/** A tape drive let into the cabinet between two places: two reels and the loop of tape under them. */
export function TapeDrive({ x, skin }: { x: number; skin: Skin }) {
  const reels = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    if (stageBridge.motionReduced()) return;
    reels.current.forEach((g, i) => g && (g.rotation.z -= dt * (i ? 0.55 : 0.8)));
  });
  return (
    <group position={[x, 6.35, FACE_Z]}>
      <Block mat={SKINS[skin].trim} size={[4.7, 5.5, 0.12]} bevel={0.06} />
      <Block mat="blackSteel" size={[4.5, 5.3, 0.14]} position={[0, 0, 0.02]} bevel={0.05} />
      {[-1.06, 1.06].map((dx, i) => (
        <group key={dx} position={[dx, 1.2, 0.2]}>
          <mesh material={material('plastic', '#3a2a20')} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[i ? 0.62 : 0.84, i ? 0.62 : 0.84, 0.12, 48]} />
          </mesh>
          <group ref={(g) => void (reels.current[i] = g)} position={[0, 0, 0.09]}>
            {[0, 1, 2].map((k) => (
              <mesh key={k} material={material('aluminium')} rotation={[0, 0, (k * Math.PI) / 3]} position={[0, 0, 0.01]}>
                <boxGeometry args={[1.94, 0.24, 0.03]} />
              </mesh>
            ))}
            <mesh material={material('aluminium')}>
              <torusGeometry args={[0.95, 0.05, 8, 56]} />
            </mesh>
            <mesh material={material('steel')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.05]}>
              <cylinderGeometry args={[0.22, 0.24, 0.16, 6]} />
            </mesh>
          </group>
        </group>
      ))}
      {[-1.5, -0.5, 0.5, 1.5].map((dx, i) => (
        <mesh key={dx} material={material('steel')} rotation={[Math.PI / 2, 0, 0]} position={[dx, -0.35 - (i % 2) * 0.2, 0.22]} castShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.3, 20]} />
        </mesh>
      ))}
      {[-1.1, 1.1].map((dx) => (
        <Block key={dx} mat="aluminium" size={[1.1, 1.5, 0.06]} position={[dx, -1.6, 0.1]} bevel={0.04} />
      ))}
      <mesh material={material('glass')} position={[0, 0, 0.4]}>
        <planeGeometry args={[4.3, 5.1]} />
      </mesh>
    </group>
  );
}

function deskGeometry(length: number) {
  const s = new THREE.Shape();
  const dz = Math.cos(DESK_TILT) * DESK_HALF;
  const dy = Math.sin(DESK_TILT) * DESK_HALF;
  const [z0, y0] = [DESK[2] + dz, DESK[1] - dy];
  // the shape's x is depth, y is height; it is turned so that depth points at the player
  s.moveTo(z0 - 0.55, 0);
  s.lineTo(z0 - 0.55, 0.42);
  s.lineTo(z0 + 0.1, 0.42);
  s.lineTo(z0 + 0.1, y0 - 0.14);
  s.lineTo(z0, y0);
  s.lineTo(DESK[2] - dz, DESK[1] + dy);
  s.lineTo(FACE_Z - 0.4, DESK[1] + dy);
  s.lineTo(FACE_Z - 0.4, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  return g;
}

/** A point on the desk at `x`, `z` down the slope and `up` out of the panel, in the frame the desk stands in. */
export const deskPoint = (x: number, z: number, up = 0.12): V3 => [x, DESK[1] + up * Math.cos(DESK_TILT) - z * Math.sin(DESK_TILT), DESK[2] + up * Math.sin(DESK_TILT) + z * Math.cos(DESK_TILT)];

/** Everything placed on the sloping desk at `x`: +y is up out of the panel, +z runs down to the player. */
export function OnDesk({ x, children }: { x: number; children: ReactNode }) {
  return (
    <group position={[x, DESK[1], DESK[2]]} rotation={[DESK_TILT, 0, 0]}>
      {children}
    </group>
  );
}

/** `seams` are the joints between cabinet doors; keep them clear of what is mounted on the face. */
export function Hall({ x0, x1, skin, tapes, seams, desks = [] }: { x0: number; x1: number; skin: Skin; tapes: readonly number[]; seams: readonly number[]; desks?: readonly number[] }) {
  const tone = SKINS[skin];
  const length = x1 - x0;
  const mid = (x0 + x1) / 2;
  const desk = useMemo(() => deskGeometry(length), [length]);
  useEffect(() => () => desk.dispose(), [desk]);
  const top = DESK_TOP;
  const { posts, screws, tubes } = useMemo(() => {
    const p: V3[] = [], q: V3[] = [];
    for (const x of seams) {
      p.push([x, (top + FACE_TOP) / 2, FACE_Z - 0.02]);
      for (const y of [top + 0.6, FACE_TOP - 0.3]) for (const dx of [-0.16, 0.16]) q.push([x + dx, y, FACE_Z + 0.02]);
    }
    return { posts: p, screws: q, tubes: Array.from({ length: Math.round(length / 5) }, (_, i): V3 => [x0 + (i + 0.5) * 5, 13.2, 3.4]) };
  }, [seams, x0, length, top]);
  return (
    <group>
      <Floor x0={x0 - 12} x1={x1 + 12} />
      {/* far wall and the cable tray above the cabinets */}
      <mesh position={[mid, 7, -7.4]} material={material('plastic', '#39423f')} receiveShadow>
        <planeGeometry args={[length + 60, 20]} />
      </mesh>
      <Block mat="iron" size={[length + 30, 0.5, 1.1]} position={[mid, 11.6, -3.4]} bevel={0.04} />
      <Rows at={tubes} size={[4.2, 0.16, 0.5]} mat="aluminium" cast={false} />
      {tubes.map((p) => (
        <mesh key={p[0]} position={[p[0], p[1] - 0.1, p[2]]} rotation={[Math.PI / 2, 0, 0]} material={tube}>
          <planeGeometry args={[4, 0.34]} />
        </mesh>
      ))}

      <Block mat="enamel" tint={tone.body} size={[length, FACE_TOP - top + 0.02, 0.6]} position={[mid, (top + FACE_TOP) / 2, FACE_Z - 0.3]} />
      <Rows at={posts} size={[0.1, FACE_TOP - top, 0.1]} mat={tone.trim} bevel={0.02} cast={false} />
      <Rows at={screws} size={[0.12, 0.12, 0.08]} mat="steel" bevel={0.05} cast={false} />
      <Block mat="enamel" tint={tone.body} size={[length, 1.14, 0.9]} position={[mid, FACE_TOP + 0.55, FACE_Z - 0.78]} bevel={0.16} />
      <Block mat={tone.trim} size={[length, 0.09, 0.98]} position={[mid, FACE_TOP - 0.02, FACE_Z - 0.76]} bevel={0.03} />
      {skin === 'word' ? <Block mat="plastic" tint="#e07a2f" size={[length, 0.16, 0.05]} position={[mid, FACE_TOP + 0.62, FACE_Z - 0.32]} bevel={0.02} cast={false} /> : null}
      <DoorFittings skin={skin} seams={seams} tapes={tapes} />
      {desks.map((x) => (
        <OnDesk key={x} x={x}>
          <DeskThings />
        </OnDesk>
      ))}
      <RunningLights x0={x0} x1={x1} />
      <Block mat="enamel" tint={tone.kick} size={[length, FACE_TOP, 3.4]} position={[mid, FACE_TOP / 2, FACE_Z - 2.4]} bevel={0.05} />

      <mesh geometry={desk} material={material('enamel', tone.desk)} position={[x1, 0, 0]} castShadow receiveShadow />
      <Block mat={tone.trim} size={[length, 0.09, 0.14]} position={[mid, top + 0.02, FACE_Z + 0.16]} bevel={0.03} />
      <Block mat="walnut" size={[length, 0.3, 0.34]} position={[mid, DESK[1] - Math.sin(DESK_TILT) * DESK_HALF - 0.06, DESK[2] + Math.cos(DESK_TILT) * DESK_HALF + 0.12]} bevel={0.08} />
      {tapes.map((x) => (
        <TapeDrive key={x} x={x} skin={skin} />
      ))}
    </group>
  );
}
