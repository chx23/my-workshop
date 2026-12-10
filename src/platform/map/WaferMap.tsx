import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CompletionRecord, UnlockMode, WorldId, WorldMeta } from '../contracts.ts';
import { getWorldLessons, isWorldUnlocked } from '../catalog.ts';
import { COLORS, ChipBlock, FlowPath, InstancedCells, Label, glowColor, type CellSpec, type V3 } from '../three/primitives.tsx';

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

function Package() {
  const half = (DIE / 2) * DIE_UNIT;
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
      <mesh position={[0, -0.7, 0]}>
        <boxGeometry args={[half * 2 + 8, 0.5, half * 2 + 8]} />
        <meshStandardMaterial color="#0b0d1f" metalness={0.4} roughness={0.7} />
      </mesh>
      <InstancedCells cells={pins} size={1} emissive={0.05} />
      <mesh position={[0, -0.18, 0]}>
        <boxGeometry args={[half * 2 + 0.6, 0.36, half * 2 + 0.6]} />
        <meshStandardMaterial color="#141838" metalness={0.8} roughness={0.25} />
      </mesh>
    </group>
  );
}

function WorldBlock({
  meta,
  completions,
  unlockMode,
  hovered,
  onHover,
  onOpen,
}: {
  meta: WorldMeta;
  completions: Readonly<Record<string, CompletionRecord>>;
  unlockMode: UnlockMode;
  hovered: boolean;
  onHover: (id: WorldId | null) => void;
  onOpen: (id: WorldId) => void;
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
    const targetY = hovered ? 0.45 : 0;
    g.position.y += (targetY - g.position.y) * Math.min(1, dt * 8);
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
  const glow = unlocked ? (hovered ? 1 : 0.3 + progress * 0.6) : hovered ? 0.35 : 0.06;

  return (
    <group ref={group} position={[cx, 0, cz]}>
      <ChipBlock
        position={[0, baseH / 2, 0]}
        size={[width, baseH, depth]}
        color={unlocked ? color : new THREE.Color(color).lerp(new THREE.Color('#2a2f5a'), 0.72).getStyle()}
        glow={glow}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(meta.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(meta.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
      >
        <group position={[0, baseH / 2, 0]}>
          <InstancedCells cells={pads} size={pads[0]?.cell ?? 0.6} emissive={unlocked ? 0.9 : 0.1} />
        </group>
      </ChipBlock>
      <Label position={[-width / 2 + 0.2, baseH + 0.5, -depth / 2 + 0.3]} tone={hovered ? 'accent' : unlocked ? 'default' : 'dim'} className="map-label">
        <span style={{ color: unlocked ? color : undefined }}>{meta.title}</span>
        <span className="map-label__count mono">
          {doneCount}/{lessons.length}
        </span>
      </Label>
    </group>
  );
}

export function WaferMap({
  worlds,
  completions,
  unlockMode,
  high,
  hovered,
  onHover,
  onOpen,
}: {
  worlds: readonly WorldMeta[];
  completions: Readonly<Record<string, CompletionRecord>>;
  unlockMode: UnlockMode;
  high: boolean;
  hovered: WorldId | null;
  onHover: (id: WorldId | null) => void;
  onOpen: (id: WorldId) => void;
}) {
  const byId = useMemo(() => Object.fromEntries(worlds.map((w) => [w.id, w])) as Record<WorldId, WorldMeta>, [worlds]);
  const [spin] = useState(() => new THREE.Euler(0, 0, 0));
  const root = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (root.current) root.current.position.y = Math.sin(state.clock.elapsedTime * 0.5) * 0.08;
  });
  return (
    <group ref={root} rotation={spin}>
      <Package />
      <BondWires high={high} />
      {worlds.map((meta) => (
        <WorldBlock
          key={meta.id}
          meta={meta}
          completions={completions}
          unlockMode={unlockMode}
          hovered={hovered === meta.id}
          onHover={onHover}
          onOpen={onOpen}
        />
      ))}
      {RAILS.map(([a, b]) => {
        const active = isWorldUnlocked(b, completions, unlockMode);
        const pa = worldCenter(byId[a], 1.05);
        const pb = worldCenter(byId[b], 1.05);
        const mid: V3 = [pa[0], 1.05, pb[2]];
        return (
          <FlowPath key={`${a}-${b}`} points={[pa, mid, pb]} color={active ? COLORS.world[b] : '#3a3f6e'} active={active} radius={0.035} packets={2} speed={0.6} />
        );
      })}
      <pointLight position={[0, 6, 0]} intensity={30} distance={30} color={glowColor(COLORS.cyan, 0.4)} />
    </group>
  );
}
