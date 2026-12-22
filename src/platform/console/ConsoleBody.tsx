import { useLayoutEffect, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as T from 'three';
import type { Direction, MazeFrame } from '../../worlds/registry.ts';
import { useBenchDrag } from '../three/useBenchDrag.ts';
import { pitch, pixelAt } from './pixels.ts';
import { COLORS, FlowPath, InstancedCells, Label, type V3 } from '../three/primitives.tsx';
import { Parts, STEEL, GOLD, GRAPHITE, MicroCells } from '../map/Hardware.tsx';
import { CANVAS_CODE, drawWithFonts } from '../three/canvasText.ts';
import { circuitTexture } from '../three/textures.ts';
import type { Snapshot } from './search.ts';

const graphite = '#222d41',
  black = '#0a101b',
  silver = '#afbbca',
  amber = '#ff8d21';
// Fixed mechanical parts only. Primitive attachments are shared across revisits.
const plates = new Map<string, RoundedBoxGeometry>();
export function Plate({
  p,
  size,
  color,
  r = 0.12,
  metal = 0.72,
  board = false,
}: {
  p: V3;
  size: V3;
  color: string;
  r?: number;
  metal?: number;
  board?: boolean;
}) {
  const key = size.join(',') + '/' + r;
  if (!plates.has(key)) plates.set(key, new RoundedBoxGeometry(...size, 2, r));
  return (
    <mesh position={p} castShadow receiveShadow>
      <primitive object={plates.get(key)!} attach="geometry" />
      <meshStandardMaterial
        color={color}
        roughness={board ? 0.47 : 0.29}
        metalness={metal}
        map={board ? circuitTexture('die') : null}
        envMapIntensity={1.25}
      />
    </mesh>
  );
}
function Knob({ p, r, h, color, lit = false }: { p: V3; r: number; h: number; color: string; lit?: boolean }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <cylinderGeometry args={[r * 0.97, r, h, 48]} />
      <meshStandardMaterial color={color} metalness={lit ? 0.26 : 0.75} roughness={0.24} emissive={color} emissiveIntensity={lit ? 0.64 : 0} />
    </mesh>
  );
}
function Ring({ p, r, w, color, lit = false }: { p: V3; r: number; w: number; color: string; lit?: boolean }) {
  return (
    <mesh position={p} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[r, w, 12, 48]} />
      <meshStandardMaterial color={color} metalness={0.72} roughness={0.3} emissive={color} emissiveIntensity={lit ? 1.3 : 0} />
    </mesh>
  );
}

// Cut marks on the two keys, a lens and a way back: words this small could not be read from the hall.
const KEY_INK = new T.MeshBasicMaterial({ color: '#0a101b' });
const KEY_MARKS = [
  mergeGeometries([new T.RingGeometry(0.13, 0.19, 32).translate(-0.05, 0.05, 0), new T.PlaneGeometry(0.24, 0.07).rotateZ(-Math.PI / 4).translate(0.16, -0.16, 0)]),
  mergeGeometries([new T.RingGeometry(0.16, 0.225, 32, 1, -Math.PI * 0.75, Math.PI * 1.5), new T.CircleGeometry(0.13, 3).rotateZ(-0.25).translate(-0.15, 0.18, 0)]),
];

// The serial plate is a local texture, retained for all visits to the machine.
const decals = new Map<string, T.CanvasTexture>();
export function Ink({ text, p, w, color = COLORS.ink2 }: { text: string; p: V3; w: number; color?: string }) {
  let map = decals.get(text);
  if (!map) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const font = `700 88px ${CANVAS_CODE}`;
    const draw = () => {
      ctx.clearRect(0, 0, 1024, 128);
      ctx.font = font;
      ctx.fillStyle = 'white';
      ctx.textAlign = 'center';
      ctx.fillText(text, 512, 94, 990);
    };
    map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    drawWithFonts([font], text, draw, map);
    decals.set(text, map);
  }
  return (
    <mesh position={p} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w, w / 8]} />
      <meshBasicMaterial color={color} map={map} transparent depthWrite={false} />
    </mesh>
  );
}
export function Display({
  frame,
  colors,
  focus,
  pick,
  memory,
  search,
}: {
  frame: MazeFrame;
  colors: readonly string[];
  focus: number;
  pick?: (i: number) => void;
  memory: boolean;
  search?: Snapshot;
}) {
  const grid = useRef<T.InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = grid.current!;
    const obj = new T.Object3D();
    const c = new T.Color();
    frame.pixels.forEach((value, i) => {
      const on = memory && focus === i;
      const h = memory ? (on ? 0.92 : 0.16 + 0.03 * value) : 0.052;
      obj.position.set(...pixelAt(i, h / 2));
      obj.scale.set(pitch * 0.91, h, pitch * 0.91);
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      c.set(colors[value]);
      if (value === 0) c.multiplyScalar(memory ? 1.9 : 0.52);
      else c.multiplyScalar(memory ? 0.85 : 1.6);
      if (on) c.addScalar(0.28);
      m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor!.needsUpdate = true;
    m.computeBoundingSphere();
  }, [frame, memory, focus, colors]);
  const center = (cell: number, y: number) => pixelAt((13 - (cell >> 2) * 4) * 16 + 2 + (cell % 4) * 4, y);
  const path = search?.active.via.map((cell) => center(cell, 0.23));
  const points = search?.discovered.map((cell) => ({
    position: center(cell, 0.16),
    scale: [0.24, 0.22, 0.24] as V3,
    color: search.queue.some((n) => n.cell === cell) ? COLORS.gold : COLORS.violet,
  }));
  return (
    <group>
      <instancedMesh
        ref={grid}
        args={[undefined, undefined, 256]}
        onClick={
          memory && pick
            ? (e) => {
                e.stopPropagation();
                if (e.instanceId !== undefined && e.delta < 5) pick(e.instanceId);
              }
            : undefined
        }
      >
        <boxGeometry />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {!memory && (
        <mesh
          position={[0, 0.081, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={
            !pick
              ? undefined
              : (e) => {
                  e.stopPropagation();
                  if (e.uv && e.delta < 5) pick(Math.min(15, Math.floor(e.uv.x * 16)) + 16 * Math.min(15, Math.floor((1 - e.uv.y) * 16)));
                }
          }
          onPointerOver={pick ? () => (document.body.style.cursor = 'crosshair') : undefined}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <planeGeometry args={[16 * pitch, 16 * pitch]} />
          <meshPhysicalMaterial
            color="#5991ab"
            envMapIntensity={0.46}
            roughness={0.36}
            metalness={0.21}
            transparent
            opacity={0.035}
            depthWrite={false}
          />
        </mesh>
      )}
      <mesh position={pixelAt(focus, memory ? 1.02 : 0.124)} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.285, 0.328, 32]} />
        <meshBasicMaterial color={COLORS.ink} toneMapped={false} />
      </mesh>
      {!memory && <Ring p={center(15, 0.1)} r={0.317} w={0.031} color={COLORS.green} lit />}
      {search &&
        !search.found &&
        search.queue.map(({ cell }, rank) => (
          <Label key={cell} position={center(cell, 0.58)} tone="gold">
            {rank + 1}
          </Label>
        ))}
      {points && <InstancedCells cells={points} emissive={3} />}
      {path && path.length > 1 && <FlowPath points={path} radius={0.048} color={search?.found ? COLORS.green : COLORS.gold} active />}
    </group>
  );
}

function Stick({ move, take, dir, active }: { active: boolean; move: (d: Direction) => void; take: () => void; dir: Direction | null }) {
  const stem = useRef<T.Group>(null);
  const begin = useBenchDrag(active);
  const lean = useRef({ x: 0, z: 0 });
  function down(e: ThreeEvent<PointerEvent>) {
    if (e.button !== 0) return;
    take();
    const plane = new T.Plane(new T.Vector3(0, 1, 0), -e.point.y);
    const hit = e.point.clone();
    begin(e, {
      plane,
      move(point) {
        // seen from far off, a pull straight up also drifts sideways: the larger of the two has to stay the larger
        const z = (hit.x - point.x) * 0.75, x = (point.z - hit.z) * 0.75;
        const k = Math.min(1, 0.46 / Math.max(Math.abs(x), Math.abs(z), 1e-6));
        lean.current.z = z * k;
        lean.current.x = x * k;
      },
      finish(commit) {
        const { x, z } = lean.current;
        lean.current = { x: 0, z: 0 };
        if (commit && Math.max(Math.abs(x), Math.abs(z)) > 0.14)
          move(Math.abs(x) > Math.abs(z) ? (x > 0 ? 'down' : 'up') : z > 0 ? 'left' : 'right');
      },
    });
  }
  useFrame((_, dt) => {
    const { rotation: r } = stem.current!;
    r.x = T.MathUtils.damp(r.x, lean.current.x + (dir === 'up' ? -0.32 : dir === 'down' ? 0.32 : 0), 23, dt);
    r.z = T.MathUtils.damp(r.z, lean.current.z + (dir === 'left' ? 0.32 : dir === 'right' ? -0.32 : 0), 23, dt);
  });
  return (
    <group
      position={[-5.35, 0.61, 0.35]}
      onPointerDown={active ? down : undefined}
      onPointerOver={active ? () => (document.body.style.cursor = 'grab') : undefined}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <Knob p={[0, 0, 0]} r={1.18} h={0.16} color={black} />
      <Ring p={[0, 0.095, 0]} r={1.06} w={0.039} color={silver} />
      <Ring p={[0, 0.086, 0]} r={0.89} w={0.017} color={COLORS.gold} lit />
      {[0, 1, 2].map((i) => (
        <Knob key={i} p={[0, 0.1 + i * 0.13, 0]} r={0.77 - i * 0.15} h={0.17} color={graphite} />
      ))}
      <group ref={stem}>
        <Knob p={[0, 0.83, 0]} r={0.188} h={1.45} color={silver} />
        <Knob p={[0, 1.28, 0]} r={0.28} h={0.22} color={black} />
        <mesh position={[0, 1.9, 0]} castShadow>
          <sphereGeometry args={[0.73, 40, 32]} />
          <meshPhysicalMaterial color={amber} metalness={0.23} roughness={0.21} clearcoat={0.96} clearcoatRoughness={0.1} />
        </mesh>
        <Ring p={[0, 1.87, 0]} r={0.726} w={0.014} color="#ab420a" />
      </group>
    </group>
  );
}
const screws = [
  [-6.55, -3.78],
  [-6.55, 3.78],
  [6.55, -3.78],
  [6.55, 3.78],
  [-3.88, 3.83],
  [3.88, 3.83],
  [-3.88, -3.83],
  [3.88, -3.83],
];
const ribs: Parameters<typeof Parts>[0]['parts'] = [];
for (const x of [-5.36, 5.36]) {
  for (let i = 0; i < 7; i++) ribs.push([[x + (i - 3) * 0.193, 0.615, 2.83], [0.112, 0.023, 0.9], black, -0.21]);
  for (let i = -5; i < 6; i++) ribs.push([[x + i * 0.151, 0.617, -2.99], [0.068, 0.031, i % 3 === 0 ? 0.37 : 0.2], i === -5 ? GOLD : STEEL]);
}
for (let i = 0; i < 44; i++) ribs.push([[(i - 21.5) * 0.23, -0.13, 4.431], [0.135, 0.16, 0.02], i % 9 === 0 ? GOLD : GRAPHITE]);
for (const [x, z] of screws) ribs.push([[x, 0.655, z], [0.182, 0.016, 0.037], black, 0.8]);
export function Housing({
  active,
  move,
  take,
  dir,
  inspect,
  reset,
}: {
  active: boolean;
  move: (d: Direction) => void;
  take: () => void;
  dir: Direction | null;
  inspect: () => void;
  reset: () => void;
}) {
  return (
    <group>
      <Plate size={[14.2, 0.49, 8.91]} p={[0, -0.56, 0]} color={black} r={0.23} />
      <Plate size={[14.1, 0.32, 8.82]} p={[0, -0.18, 0]} color={STEEL} />
      <Plate size={[14.02, 0.07, 8.78]} p={[0, 0.01, 0]} color={GOLD} r={0.025} />
      <Plate size={[14.16, 0.56, 8.9]} p={[0, 0.32, 0]} color="#46576c" r={0.25} />
      <Plate size={[7.91, 0.22, 7.91]} p={[0, 0.68, 0]} color={black} r={0.107} />
      <Plate size={[7.47, 0.13, 7.47]} p={[0, 0.84, 0]} color={STEEL} r={0.06} />
      <Plate size={[7.39, 0.135, 7.39]} p={[0, 0.86, 0]} color="#080f1c" r={0.06} />
      <Parts parts={ribs} />
      {screws.map(([x, z], i) => (
        <Knob key={i} p={[x, 0.61, z]} h={0.075} r={0.132} color={silver} />
      ))}
      <Ink text="CS / 16" w={4.1} p={[-5.38, 0.627, -2.41]} color={COLORS.ink} />
      <Ink text="PX—06" w={4.1} p={[5.34, 0.627, -2.41]} />
      <Ink text="MATRIX   16 × 16" w={3.01} p={[0, 0.624, 4.112]} />
      <Stick active={active} move={move} dir={dir} take={take} />
      {(
        [
          [-0.66, 5.82, amber, inspect],
          [0.8, 4.97, COLORS.cyan, reset],
        ] as const
      ).map(([z, x, color, run], i) => (
        <group
          key={x}
          position={[x, 0.62, z]}
          onPointerDown={
            active
              ? (e) => {
                  e.stopPropagation();
                  e.eventObject.position.y = 0.52;
                }
              : undefined
          }
          onPointerUp={(e) => {
            e.eventObject.position.y = 0.62;
          }}
          onClick={
            !active
              ? undefined
              : (e) => {
                  e.stopPropagation();
                  if (e.delta < 5) run();
                }
          }
          onPointerOver={
            active
              ? (e) => {
                  document.body.style.cursor = 'pointer';
                  e.eventObject.scale.setScalar(1.045);
                }
              : undefined
          }
          onPointerOut={(e) => {
            document.body.style.cursor = '';
            e.eventObject.scale.setScalar(1);
            e.eventObject.position.y = 0.62;
          }}
        >
          <Knob p={[0, 0, 0]} r={0.756} h={0.09} color={black} />
          <Ring p={[0, 0.066, 0]} r={0.655} w={0.046} color={STEEL} />
          <Knob p={[0, 0.157, 0]} r={0.555} h={0.204} color={color} lit />
          <Ring p={[0, 0.247, 0]} r={0.481} w={0.033} color={color} lit />
          <mesh position={[0, 0.262, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={KEY_MARKS[i]} material={KEY_INK} raycast={() => undefined} />
        </group>
      ))}
      <Knob p={[-5.33, 0.63, -1.99]} r={0.066} h={0.04} color={COLORS.green} lit />
    </group>
  );
}

export function Motherboard() {
  return (
    <group>
      <Plate size={[13.82, 0.31, 8.63]} p={[0, -0.22, 0]} color="#286374" board />
      <mesh position={[0, -0.049, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[13.68, 8.51]} />
        <meshStandardMaterial map={circuitTexture('die')} color="#986738" roughness={0.39} metalness={0.6} />
      </mesh>
      {[-5.44, 5.44].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <MicroCells w={2.24} d={7.8} high seed={x > 0 ? 7 : 9} />
        </group>
      ))}
      {[-3.9, 3.9].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <MicroCells w={10} d={1.42} high seed={5} />
        </group>
      ))}
      {[-4.19, 4.19].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Knob p={[0, 0.36, 0]} r={0.091} h={1.04} color={GOLD} />
          <Ring p={[0, 0.07, 0]} r={0.24} w={0.027} color={GOLD} />
        </group>
      ))}
    </group>
  );
}
