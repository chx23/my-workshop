import { stageBridge } from '../three/stageBridge.ts';
import { Package, MicroCells } from './Hardware.tsx';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CompletionRecord, UnlockMode, WorldId, WorldMeta } from '../contracts.ts';
import { challenges, personal } from '../challenges.ts';
import { isWorldUnlocked } from '../catalog.ts';
import { COLORS, ChipBlock, FlowPath, InstancedCells, Label, PulseRing, glowColor, type CellSpec, type V3 } from '../three/primitives.tsx';
import { circuitTexture } from '../three/textures.ts';
import type { ActId } from './acts.ts';

export const DIE_UNIT = 1.55;
const DIE = 12;

export function worldCenter(meta: WorldMeta, y = 0): V3 {
  const [x, z, w, d] = meta.mapSlot;
  return [(x + w / 2 - DIE / 2) * DIE_UNIT, y, (z + d / 2 - DIE / 2) * DIE_UNIT];
}

/** Prerequisite edges drawn as power rails between world blocks. */
const RAILS: readonly [WorldId, WorldId][] = [
  ['bits', 'logic'],
  ['logic', 'cpu'],
  ['cpu', 'compiler'],
  ['cpu', 'os'],
  ['bits', 'algo'],
  ['algo', 'ai'],
  ['algo', 'theory'],
];

function WorldBlock({
  meta,
  completions,
  unlockMode,
  hovered,
  featured,
  act,
  order,
  high,
  still,
  onHover,
  onOpen,
}: {
  meta: WorldMeta;
  completions: Readonly<Record<string, CompletionRecord>>;
  unlockMode: UnlockMode;
  hovered: boolean;
  featured: boolean;
  act: ActId;
  order: number;
  high: boolean;
  still: boolean;
  onHover: (id: WorldId | null) => void;
  onOpen: (id: WorldId, e: ThreeEvent<MouseEvent>) => void;
}) {
  const [, , w, d] = meta.mapSlot;
  const color = COLORS.world[meta.id];
  const lessons = useMemo(() => challenges.filter(c=>c.world===meta.id && c.kind==='lesson'), [meta.id]);
  const doneCount = lessons.filter((l) => personal(completions,l)).length;
  const progress = lessons.length ? doneCount / lessons.length : 0;
  const unlocked = isWorldUnlocked(meta.id, completions, unlockMode);
  const width = w * DIE_UNIT - 0.36;
  const depth = d * DIE_UNIT - 0.36;
  const baseH = 0.32 + progress * 0.5;
  const group = useRef<THREE.Group>(null);
  const contact = useRef<THREE.MeshStandardMaterial>(null);
  const clock = useRef(0);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!still) clock.current = act === 'power' ? clock.current + Math.min(dt, 0.06) : 0;
    const beat = THREE.MathUtils.smoothstep(clock.current - order * 0.24, 0.8, 1.2);
    const drive = still || act !== 'power' ? 1 : beat;
    if (contact.current) contact.current.emissiveIntensity = drive * (act === 'night' ? progress : hovered || featured ? 2.4 : 0.75);
    // layers act: blocks float apart in a staggered stack, revealing the routing below
    const lift = act === 'layers' || act === 'micro' ? 1.2 + (order % 4) * 0.55 + Math.floor(order / 4) * 0.3 : 0;
    const targetY = lift + (hovered ? 0.45 : 0);
    if (stageBridge.motionReduced()) g.position.y = targetY;
    else g.position.y += (targetY - g.position.y) * Math.min(1, dt * (act === 'layers' || act === 'micro' ? 1.6 : 6));
  });

  // lesson pads laid out in rows on the block's top face
  const pads = useMemo(() => {
    const cols = Math.max(1, Math.round(Math.sqrt((lessons.length * width) / depth)));
    const rows = Math.ceil(lessons.length / cols);
    const cell = Math.min((width - 0.6) / cols, (depth - 0.9) / rows, 0.9);
    return lessons.map((l, i) => {
      const cx = (i % cols) - (cols - 1) / 2;
      const cz = Math.floor(i / cols) - (rows - 1) / 2;
      const done = personal(completions,l);
      return {
        position: [cx * cell, baseH / 2 + 0.4, cz * cell + 0.22] as V3,
        scale: [0.36, done ? 0.16 : 0.05, 0.08] as V3,
        color: done ? COLORS.gold : unlocked ? new THREE.Color(color).multiplyScalar(0.35).getStyle() : '#1b1f40',
        cell,
      };
    });
  }, [lessons, completions, width, depth, baseH, color, unlocked]);
  const [cx, , cz] = worldCenter(meta);
  const awake = unlocked ? (hovered ? 1 : featured ? 0.85 : 0.3 + progress * 0.6) : hovered || featured ? 0.4 : 0.06;
  // night: only worlds with finished lessons keep their light
  const glow = act === 'night' && !hovered ? (progress > 0 ? 0.25 + progress * 0.6 : 0.03) : awake;

  return (
    <group ref={group} position={[cx, 0, cz]}>
      <ChipBlock
        position={[0, baseH / 2, 0]}
        size={[width, baseH, depth]}
        color={unlocked ? color : new THREE.Color(color).lerp(new THREE.Color('#2a2f5a'), 0.72).getStyle()}
        glow={glow}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 5) onOpen(meta.id, e);
        }}
        onPointerOver={() => onHover(meta.id)}
        onPointerOut={() => onHover(null)}
      >
        <group position={[0, baseH / 2, 0]}>
          <mesh position={[0, 0.16, -depth / 2 + 0.15]}>
            <boxGeometry args={[width - 0.8, 0.09, 0.085]} />
            <meshStandardMaterial ref={contact} color={COLORS.oxide} emissive={color} emissiveIntensity={0} />
          </mesh>
          <MicroCells w={width} d={depth} seed={order} high={high} />
          <InstancedCells cells={pads} size={pads[0]?.cell ?? 0.6} emissive={unlocked ? 0.9 : 0.1} />
        </group>
      </ChipBlock>
      {(hovered || featured) && (
        <Label position={[0, baseH + 1.4, 0]} tone={hovered || featured ? 'accent' : unlocked ? 'default' : 'dim'} className="map-label">
          <span style={{ color: unlocked ? color : undefined }}>{meta.title}</span>
          <span className="map-label__count mono">
            {doneCount}/{lessons.length}
          </span>
        </Label>
      )}
    </group>
  );
}

/** Power-on wave: a ring of light expanding across the die, lighting the blocks it passes. */
function PowerWave({ on }: { on: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current = (t.current + dt / 3.6) % 1;
    const k = t.current;
    const r = 0.5 + k * 12;
    const m = ring.current;
    if (m) {
      m.scale.set(r, r, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = on ? (1 - k) * 0.24 : 0;
      m.visible = on;
    }
    if (light.current) {
      light.current.intensity = on ? (1 - k) * 60 : 0;
      light.current.distance = r + 4;
    }
  });
  return (
    <group position={[0, 0.9, 0]}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.994, 1, 96]} />
        <meshBasicMaterial
          color={glowColor(COLORS.cyan, 2.4)}
          transparent
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <pointLight ref={light} color={COLORS.cyan} intensity={0} distance={10} />
    </group>
  );
}

/** Revealed during the layers act: the routing layer glowing beneath the lifted blocks. */
function RoutingLayer({ on }: { on: boolean }) {
  const half = (DIE / 2) * DIE_UNIT;
  const tex = useMemo(() => circuitTexture('die'), []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    const m = mat.current;
    if (m) m.opacity += ((on ? 0.9 : 0) - m.opacity) * (stageBridge.motionReduced() ? 1 : Math.min(1, dt * 1.2));
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <planeGeometry args={[half * 2, half * 2]} />
      <meshBasicMaterial
        ref={mat}
        map={tex}
        color={glowColor(COLORS.cyan, 1.2)}
        transparent
        opacity={0}
        toneMapped={false}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

export function WaferMap({
  worlds,
  completions,
  unlockMode,
  high,
  hovered,
  featured = null,
  act = 'power',
  still = false,
  onHover,
  onOpen,
}: {
  worlds: readonly WorldMeta[];
  completions: Readonly<Record<string, CompletionRecord>>;
  unlockMode: UnlockMode;
  high: boolean;
  hovered: WorldId | null;
  featured?: WorldId | null;
  act?: ActId;
  /** Reduced motion: no autonomous bob, waves or heartbeat. */
  still?: boolean;
  onHover: (id: WorldId | null) => void;
  onOpen: (id: WorldId, e: ThreeEvent<MouseEvent>) => void;
}) {
  const rails = useMemo(() => {
    const byId = Object.fromEntries(worlds.map((w) => [w.id, w])) as Record<WorldId, WorldMeta>;
    return RAILS.map(([a, b]) => {
      const pa = worldCenter(byId[a], 1.35),
        pb = worldCenter(byId[b], 1.35);
      const points: V3[] = [pa, [pa[0], 1.35, pb[2]], pb];
      return { a, b, points };
    });
  }, [worlds]);
  const root = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (root.current) root.current.position.y = still ? 0 : Math.sin(state.clock.elapsedTime * 0.5) * 0.08;
  });
  const flood = act === 'flood';
  const night = act === 'night';
  return (
    <group ref={root}>
      <Package high={high} layers={act === 'layers' || act === 'micro'} still={still} night={night} />
      <RoutingLayer on={act === 'layers' || act === 'micro'} />
      <PowerWave on={act === 'power' && !still} />
      {night && !still ? <PulseRing position={[0, 0.25, 0]} color={COLORS.cyan} radius={2.2} loop={1} /> : null}
      {worlds.map((meta, i) => (
        <WorldBlock
          key={meta.id}
          meta={meta}
          completions={completions}
          unlockMode={unlockMode}
          hovered={hovered === meta.id}
          featured={featured === meta.id}
          act={act}
          order={i}
          high={high}
          still={still}
          onHover={onHover}
          onOpen={onOpen}
        />
      ))}
      {rails.map(({ a, b, points }) => {
        const active = flood || (!night && (isWorldUnlocked(b, completions, unlockMode) || featured === a || featured === b));
        return (
          <FlowPath
            key={`${a}-${b}`}
            points={points}
            color={active ? (hovered ? COLORS.cyan : COLORS.gold) : '#917755'}
            active={active && !still}
            radius={flood ? 0.05 : 0.035}
            packets={flood ? 5 : 2}
            speed={flood ? 2.2 : 0.6}
          />
        );
      })}
      <pointLight position={[0, 6, 0]} intensity={night ? 8 : 30} distance={30} color={glowColor(COLORS.cyan, 0.4)} />
    </group>
  );
}

/** World-space centre and footprint of a world block (the swarm pours into it on open). */
export function worldBox(meta: WorldMeta): { center: V3; size: V3 } {
  const [, , w, d] = meta.mapSlot;
  return { center: worldCenter(meta, 0.6), size: [w * DIE_UNIT * 0.8, 0.8, d * DIE_UNIT * 0.8] };
}
