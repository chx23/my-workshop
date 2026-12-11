import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CompletionRecord, UnlockMode, WorldId, WorldMeta } from '../contracts.ts';
import { getWorldLessons, isWorldUnlocked } from '../catalog.ts';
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

function BondWires({ high }: { high: boolean }) {
  const wires = useMemo(() => {
    const out: V3[][] = [];
    const half = (DIE / 2) * DIE_UNIT;
    const n = high ? 14 : 8;
    for (let side = 0; side < 4; side += 1) {
      for (let i = 0; i < n; i += 1) {
        const t = (i + 0.5) / n - 0.5;
        const along = t * half * 1.8;
        const inner: V3 = side === 0 ? [along, 0.5, -half + 0.4] : side === 1 ? [half - 0.4, 0.5, along] : side === 2 ? [along, 0.5, half - 0.4] : [-half + 0.4, 0.5, along];
        const outer: V3 = side === 0 ? [along * 1.18, -0.35, -half - 3.2] : side === 1 ? [half + 3.2, -0.35, along * 1.18] : side === 2 ? [along * 1.18, -0.35, half + 3.2] : [-half - 3.2, -0.35, along * 1.18];
        const mid: V3 = [(inner[0] + outer[0]) / 2, 1.6, (inner[2] + outer[2]) / 2];
        out.push([inner, mid, outer]);
      }
    }
    return out;
  }, [high]);
  const geoms = useMemo(
    () =>
      wires.map((w) => {
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...w[0]), new THREE.Vector3(...w[1]), new THREE.Vector3(...w[2]));
        return new THREE.TubeGeometry(curve, 20, 0.022, 5, false);
      }),
    [wires]
  );
  return (
    <group>
      {geoms.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#d9a53a" metalness={0.95} roughness={0.25} emissive={COLORS.gold} emissiveIntensity={0.25} />
        </mesh>
      ))}
    </group>
  );
}

function Package({ layers }: { layers: boolean }) {
  const half = (DIE / 2) * DIE_UNIT;
  const traces = useMemo(() => circuitTexture('die'), []);
  const base = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const b = base.current;
    if (b) b.position.y += ((layers ? -1.6 : -0.7) - b.position.y) * Math.min(1, dt * 1.5);
  });
  const pins = useMemo(() => {
    const cells: CellSpec[] = [];
    const n = 22;
    for (let side = 0; side < 4; side += 1) {
      for (let i = 0; i < n; i += 1) {
        const along = ((i + 0.5) / n - 0.5) * (half * 2 + 6);
        const r = half + 4.6;
        const p: V3 = side === 0 ? [along, -0.55, -r] : side === 1 ? [r, -0.55, along] : side === 2 ? [along, -0.55, r] : [-r, -0.55, along];
        const s: V3 = side % 2 === 0 ? [0.35, 0.12, 1.4] : [1.4, 0.12, 0.35];
        cells.push({ position: p, scale: s, color: '#8a8fa8' });
      }
    }
    return cells;
  }, [half]);
  return (
    <group>
      <mesh ref={base} position={[0, -0.7, 0]} receiveShadow>
        <boxGeometry args={[half * 2 + 8, 0.5, half * 2 + 8]} />
        <meshPhysicalMaterial color="#0a0c1c" metalness={0.3} roughness={0.55} clearcoat={0.6} clearcoatRoughness={0.4} />
      </mesh>
      <InstancedCells cells={pins} size={1} emissive={0.05} />
      {/* the silicon die: routed copper under a lacquer coat (no iridescence: its shader stalls Metal for seconds) */}
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <boxGeometry args={[half * 2 + 0.6, 0.36, half * 2 + 0.6]} />
        <meshPhysicalMaterial
          color="#15183a"
          metalness={0.85}
          roughness={0.32}
          roughnessMap={traces}
          emissive={COLORS.cyan}
          emissiveMap={traces}
          emissiveIntensity={0.18}
          clearcoat={1}
          clearcoatRoughness={0.1}
        />
      </mesh>
    </group>
  );
}

function WorldBlock({
  meta,
  completions,
  unlockMode,
  hovered,
  featured,
  act,
  order,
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
  onHover: (id: WorldId | null) => void;
  onOpen: (id: WorldId, e: ThreeEvent<MouseEvent>) => void;
}) {
  const [, , w, d] = meta.mapSlot;
  const color = COLORS.world[meta.id];
  const lessons = getWorldLessons(meta.id);
  const doneCount = lessons.filter((l) => completions[l.id]).length;
  const progress = lessons.length ? doneCount / lessons.length : 0;
  const unlocked = isWorldUnlocked(meta.id, completions, unlockMode);
  const width = w * DIE_UNIT - 0.36;
  const depth = d * DIE_UNIT - 0.36;
  const baseH = 0.32 + progress * 0.5;
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    // layers act: blocks float apart in a staggered stack, revealing the routing below
    const lift = act === 'layers' ? 1.2 + (order % 4) * 0.55 + Math.floor(order / 4) * 0.3 : 0;
    const targetY = lift + (hovered ? 0.45 : 0);
    g.position.y += (targetY - g.position.y) * Math.min(1, dt * (act === 'layers' ? 1.6 : 6));
  });

  // lesson pads laid out in rows on the block's top face
  const pads = useMemo(() => {
    const cols = Math.max(1, Math.round(Math.sqrt((lessons.length * width) / depth)));
    const rows = Math.ceil(lessons.length / cols);
    const cell = Math.min((width - 0.6) / cols, (depth - 0.9) / rows, 0.9);
    return lessons.map((l, i) => {
      const cx = (i % cols) - (cols - 1) / 2;
      const cz = Math.floor(i / cols) - (rows - 1) / 2;
      const done = Boolean(completions[l.id]);
      return {
        position: [cx * cell, baseH / 2 + 0.06, cz * cell + 0.22] as V3,
        scale: [0.62, done ? 0.16 : 0.06, 0.62] as V3,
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
          onOpen(meta.id, e);
        }}
        onPointerOver={() => onHover(meta.id)}
        onPointerOut={() => onHover(null)}
      >
        <group position={[0, baseH / 2, 0]}>
          <InstancedCells cells={pads} size={pads[0]?.cell ?? 0.6} emissive={unlocked ? 0.9 : 0.1} />
        </group>
      </ChipBlock>
      <Label position={[-width / 2 + 0.2, baseH + 0.5, -depth / 2 + 0.3]} tone={hovered || featured ? 'accent' : unlocked ? 'default' : 'dim'} className="map-label">
        <span style={{ color: unlocked ? color : undefined }}>{meta.title}</span>
        <span className="map-label__count mono">
          {doneCount}/{lessons.length}
        </span>
      </Label>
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
    const r = 0.5 + k * 17;
    const m = ring.current;
    if (m) {
      m.scale.set(r, r, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = on ? (1 - k) * 0.5 : 0;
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
        <ringGeometry args={[0.97, 1, 96]} />
        <meshBasicMaterial color={glowColor(COLORS.cyan, 2.4)} transparent toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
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
    if (m) m.opacity += ((on ? 0.9 : 0) - m.opacity) * Math.min(1, dt * 1.2);
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <planeGeometry args={[half * 2, half * 2]} />
      <meshBasicMaterial ref={mat} map={tex} color={glowColor(COLORS.cyan, 1.2)} transparent opacity={0} toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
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
  const byId = useMemo(() => Object.fromEntries(worlds.map((w) => [w.id, w])) as Record<WorldId, WorldMeta>, [worlds]);
  const root = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (root.current) root.current.position.y = still ? 0 : Math.sin(state.clock.elapsedTime * 0.5) * 0.08;
  });
  const flood = act === 'flood';
  const night = act === 'night';
  return (
    <group ref={root}>
      <Package layers={act === 'layers'} />
      <BondWires high={high} />
      <RoutingLayer on={act === 'layers'} />
      {!still ? <PowerWave on={act === 'power'} /> : null}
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
          onHover={onHover}
          onOpen={onOpen}
        />
      ))}
      {RAILS.map(([a, b]) => {
        const active = flood || (!night && isWorldUnlocked(b, completions, unlockMode));
        const pa = worldCenter(byId[a], 1.05);
        const pb = worldCenter(byId[b], 1.05);
        const mid: V3 = [pa[0], 1.05, pb[2]];
        return (
          <FlowPath
            key={`${a}-${b}`}
            points={[pa, mid, pb]}
            color={active ? COLORS.world[b] : '#3a3f6e'}
            active={active}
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
