import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { STORAGE_BY_ID, STORAGE_LEVELS, formatBytes, formatLatency, type StorageId } from '../../engine/storage.ts';
import { FLOOR, floorAt, floorWidth, floorY, moved } from './geometry.ts';
import { Blocks, LIT, Many } from './parts.tsx';

/**
 * The archive building, cut open. The nearer the roof, the nearer the CPU: small quick rooms
 * belong on top, the big slow store underground. Any floor can be pulled out and pushed in elsewhere.
 */
const DEPTH = 2.5;
const SMALLEST = STORAGE_LEVELS[0].capacityBytes;
const LARGEST = STORAGE_LEVELS[STORAGE_LEVELS.length - 1].capacityBytes;
export const widthOf = (id: StorageId) => floorWidth(STORAGE_BY_ID[id].capacityBytes, SMALLEST, LARGEST);

const LIGHT: Record<StorageId, string> = { register: '#ffd27a', cache: '#8fe3b0', ram: '#7cc4f0', ssd: '#b9a5f2', hdd: '#e8a07a' };
const platter = new THREE.CylinderGeometry(0.62, 0.62, 0.05, 56);
const spindle = new THREE.CylinderGeometry(0.14, 0.14, 0.2, 24);

/** What a floor keeps, sized to its room. `w` is the clear width inside. */
function Contents({ id, w }: { id: StorageId; w: number }) {
  const spin = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (spin.current && !stageBridge.motionReduced()) spin.current.rotation.y -= dt * 5;
  });
  const parts = useMemo(() => {
    const row = (n: number, step: number, y: number, z: number): V3[] => Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * step, y, z]);
    if (id === 'register') return { a: [0.24, 0.62].flatMap((y) => row(4, 0.52, y, -0.2)), b: [0.24, 0.62].flatMap((y) => row(4, 0.52, y, 0.1)) };
    if (id === 'cache') return { a: row(4, 0.86, 0.2, 0), b: row(20, 0.17, 0.12, 0.33) };
    if (id === 'ram') return { a: row(Math.floor(w / 0.62), 0.62, 0.42, -0.1), b: Array.from({ length: Math.floor(w / 0.62) }, (_, i) => [0.22, 0.44, 0.66].map((y) => [(i - (Math.floor(w / 0.62) - 1) / 2) * 0.62 + 0.05, y, 0.32] as const)).flat() };
    if (id === 'ssd') return { a: [0.12, 0.42, 0.72].flatMap((y) => row(3, 1.72, y, -0.1)), b: [0.2, 0.5, 0.8].flatMap((y) => row(9, 0.56, y, 0.12)) };
    return { a: row(4, 1.62, 0.1, 0), b: row(4, 1.62, 0.46, 0) };
  }, [id, w]);
  if (id === 'register')
    return (
      <group>
        <Blocks at={parts.a} size={[0.46, 0.32, 0.7]} mat="brass" bevel={0.03} />
        <Many at={parts.b} geometry={small} mat="enamel" tint={LIGHT.register} />
      </group>
    );
  if (id === 'cache')
    return (
      <group>
        <Block mat="enamel" tint="#1c4a37" size={[w - 0.3, 0.08, 1]} position={[0, 0.06, 0]} bevel={0.02} />
        <Blocks at={parts.a} size={[0.62, 0.16, 0.5]} mat="plastic" tint="#14171c" bevel={0.03} />
        <Blocks at={parts.b} size={[0.06, 0.04, 0.12]} mat="brass" bevel={0.01} cast={false} />
      </group>
    );
  if (id === 'ram')
    return (
      <group>
        <Blocks at={parts.a} size={[0.08, 0.82, 1.5]} mat="enamel" tint="#1f5a3e" bevel={0.02} />
        <Blocks at={parts.b} size={[0.06, 0.16, 0.5]} mat="plastic" tint="#101319" bevel={0.02} />
      </group>
    );
  if (id === 'ssd')
    return (
      <group>
        <Blocks at={parts.a} size={[1.62, 0.06, 1.1]} mat="enamel" tint="#20304a" bevel={0.02} />
        <Blocks at={parts.b} size={[0.44, 0.1, 0.5]} mat="plastic" tint="#14171c" bevel={0.02} />
      </group>
    );
  return (
    <group>
      <Blocks at={parts.a} size={[1.5, 0.16, 1.5]} mat="aluminium" bevel={0.05} />
      {parts.b.map((p, i) => (
        <group key={i} position={[p[0], 0.24, p[2]]}>
          <group ref={i === 0 ? spin : undefined}>
            {[0, 0.14, 0.28].map((y) => (
              <mesh key={y} geometry={platter} material={material('steel', '#d3d9df')} position={[0, y, 0]} castShadow />
            ))}
          </group>
          <mesh geometry={spindle} material={material('brass')} position={[0, 0.3, 0]} />
          <Block mat="brass" size={[0.08, 0.05, 0.72]} position={[0.52, 0.38, 0.34]} rotation={[0, 0.7, 0]} bevel={0.01} />
        </group>
      ))}
    </group>
  );
}
const small = new THREE.BoxGeometry(0.3, 0.12, 0.12);

export interface FloorLook {
  /** Served or missed right now, or out of order. */
  readonly tone?: 'plain' | 'hit' | 'miss' | 'bad';
  readonly note?: string;
}

function FloorBox({ id, look, timed, hot, home }: { id: StorageId; look: FloorLook; timed: boolean; hot: boolean; home: ReactNode }) {
  const l = STORAGE_BY_ID[id];
  const w = widthOf(id);
  const h = FLOOR.height;
  // the narrowest plate has room for one fact beside the name
  const line = look.note ? l.name : `${l.name}　${formatBytes(l.capacityBytes)}`;
  const time = look.note ?? (timed ? formatLatency(l.latencyNs) : '多久？');
  const tone = look.tone ?? 'plain';
  return (
    <group position={[FLOOR.right - w / 2, 0, 0]}>
      <Block mat="granite" tint="#cfcabf" size={[w, 0.16, DEPTH]} position={[0, -h / 2 + 0.08, 0]} bevel={0.03} />
      <Block mat="granite" tint="#cfcabf" size={[w, 0.08, DEPTH]} position={[0, h / 2 - 0.05, 0]} bevel={0.02} />
      <Block mat="ceramic" tint="#8b8371" size={[w - 0.06, h - 0.2, 0.1]} position={[0, 0.02, -DEPTH / 2 + 0.06]} bevel={0.01} cast={false} />
      <Block mat="granite" tint="#cfcabf" size={[0.12, h - 0.2, DEPTH]} position={[-w / 2 + 0.06, 0.02, 0]} bevel={0.02} />
      <group position={[0, -h / 2 + 0.17, -0.1]} scale={0.84}>
        <Contents id={id} w={(w - 0.4) / 0.84} />
      </group>
      {/* a strip of light under the ceiling, in the colour of this kind of store */}
      <mesh position={[0, h / 2 - 0.12, 0.35]} material={strips[id]}>
        <boxGeometry args={[w - 0.5, 0.035, 0.08]} />
      </mesh>
      {home}
      <group position={[0, -h / 2 + 0.14, DEPTH / 2 + 0.03]}>
        <Block mat={tone === 'bad' ? 'enamel' : 'brass'} tint={tone === 'bad' ? '#a8321f' : hot ? '#f0c983' : undefined} size={[w, 0.42, 0.08]} bevel={0.03} />
        <mesh material={tone === 'hit' ? plates.hit : tone === 'miss' ? plates.miss : LIT.ink} position={[0, 0, 0.042]}>
          <planeGeometry args={[w - 0.1, 0.34]} />
        </mesh>
        <Engraving glow text={line} height={0.36} weight={700} color="#f3e3bf" align="left" position={[-w / 2 + 0.12, 0, 0.046]} />
        <Engraving glow text={time} height={0.36} weight={700} color={timed || look.note ? '#ffc65a' : '#9c8f78'} align="right" position={[w / 2 - 0.12, 0, 0.046]} />
      </group>
    </group>
  );
}
const strips = Object.fromEntries(Object.entries(LIGHT).map(([id, c]) => [id, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.15), toneMapped: false })])) as Record<StorageId, THREE.MeshBasicMaterial>;
const plates = { hit: new THREE.MeshBasicMaterial({ color: '#0f4a2c' }), miss: new THREE.MeshBasicMaterial({ color: '#5e1a10' }) };

export function Building({ order, live, timed, looks, onMove, onTap, home }: {
  order: readonly StorageId[];
  live: boolean;
  timed: boolean;
  looks: Partial<Record<StorageId, FloorLook>>;
  onMove: (from: number, to: number) => void;
  /** A plain click, when floors are chosen rather than moved. */
  onTap?: (id: StorageId) => void;
  home?: { readonly id: StorageId; readonly thing: ReactNode };
}) {
  const [grab, setGrab] = useState<{ id: StorageId; from: number; to: number } | null>(null);
  const [chosen, setChosen] = useState<StorageId | null>(null);
  const hand = useRef<number | null>(null);
  useEffect(() => {
    if (!live) setChosen(null);
  }, [live]);
  const seen = grab ? moved(order, grab.from, grab.to) : order;
  const tap = (id: StorageId) => {
    if (onTap) return onTap(id);
    if (chosen === null) return setChosen(id);
    setChosen(null);
    if (chosen !== id) onMove(order.indexOf(chosen), order.indexOf(id));
  };
  return (
    <group>
      {STORAGE_LEVELS.map(({ id }) => (
        <Floor
          key={id}
          id={id}
          place={seen.indexOf(id)}
          hand={grab?.id === id ? hand : null}
          out={grab?.id === id || chosen === id}
          live={live}
          timed={timed}
          look={looks[id] ?? {}}
          home={home?.id === id ? home.thing : null}
          onHold={(y) => {
            hand.current = y;
            const from = order.indexOf(id);
            const to = floorAt(y);
            setGrab((g) => {
              if (g?.to === to) return g;
              sfx('tick', { gain: 0.5 });
              return { id, from, to };
            });
          }}
          onLeave={(commit) => {
            const to = hand.current === null ? null : floorAt(hand.current);
            hand.current = null;
            setGrab(null);
            if (commit && to !== null) onMove(order.indexOf(id), to);
          }}
          onTap={() => tap(id)}
        />
      ))}
    </group>
  );
}

function Floor({ id, place, hand, out, live, timed, look, home, onHold, onLeave, onTap }: {
  id: StorageId;
  place: number;
  hand: React.RefObject<number | null> | null;
  out: boolean;
  live: boolean;
  timed: boolean;
  look: FloorLook;
  home: ReactNode;
  onHold: (y: number) => void;
  onLeave: (commit: boolean) => void;
  onTap: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const y = useSpring(floorY(place), 150, 17) as { current: number };
  const z = useSpring(out ? 1 : hot ? 0.16 : 0, 170, 18);
  useFrame(() => {
    // let go, the floor falls from where the hand held it
    if (hand && hand.current !== null) y.current = hand.current;
    ref.current!.position.set(0, y.current, z.current * 0.9);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -e.point.z);
    const home = floorY(place);
    let grip: number | null = null;
    let far = false;
    start(e, {
      plane,
      move(p) {
        grip ??= p.y - home;
        const at = p.y - grip;
        if (!far && Math.abs(at - home) < 0.14) return;
        if (!far) sfx('press', { gain: 0.6 });
        far = true;
        onHold(THREE.MathUtils.clamp(at, floorY(FLOOR.count - 1) - 0.25, floorY(0) + 0.35));
      },
      finish(commit) {
        if (!far) return void (commit && (sfx('tick'), onTap()));
        sfx(commit ? 'relay' : 'tick', { pitch: 0.7 });
        onLeave(commit);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={live ? down : undefined}>
      <FloorBox id={id} look={look} timed={timed} hot={hot || out} home={home} />
    </group>
  );
}
