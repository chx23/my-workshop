import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CompletionRecord, LessonMeta, UnlockMode, WorldMeta } from '../contracts.ts';
import { isLessonUnlocked } from '../contracts.ts';
import { COLORS, ChipBlock, DieFloor, FlowPath, Label, PulseRing, type V3 } from '../three/primitives.tsx';

import { positionFor, Machine, nodesFor } from './WorldMachines.tsx';
import { stageBridge } from '../three/stageBridge.ts';

function LessonNode({
  lesson,
  position,
  color,
  done,
  demo,
  world,
  unlocked,
  current,
  hovered,
  onHover,
  onOpen,
}: {
  lesson: LessonMeta;
  position: V3;
  color: string;
  done: boolean;
  demo: boolean;
  world: WorldMeta['id'];
  unlocked: boolean;
  current: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onOpen: (id: string) => void;
}) {
  const big = lesson.flagship || lesson.kind === 'sandbox';
  const size: V3 = big ? [1.7, 0.5, 1.7] : [1.2, 0.36, 1.2];
  const ref = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    const g = ref.current;
    if (!g) return;
    const lift = hovered ? 0.35 : current ? 0.12 + Math.sin(state.clock.elapsedTime * 2.2) * 0.08 : 0;
    g.position.y = stageBridge.motionReduced() ? Number(hovered) * 0.35 : THREE.MathUtils.damp(g.position.y, lift, 10, dt);
  });
  const tint = demo ? COLORS.violet : done ? COLORS.gold : unlocked ? color : '#475778';
  return (
    <group position={[position[0], position[1] + 0.17, position[2]]}>
      <group
        ref={ref}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(lesson.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(lesson.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
      >
        <ChipBlock
          position={[0, size[1] / 2, 0]}
          size={size}
          color={tint}
          glow={done ? 0.9 : unlocked ? (hovered ? 1 : current ? 0.7 : 0.3) : 0}
        />
        {world === 'bits' && (
          <group rotation={[done ? -0.49 : 0.49, 0, 0]} position={[0, size[1], 0]}>
            <mesh position={[0, 0.32, 0]}>
              <cylinderGeometry args={[0.13, 0.18, 0.78, 16]} />
              <meshStandardMaterial color={COLORS.ink2} metalness={0.84} roughness={0.18} />
            </mesh>
            <mesh position={[0, 0.78, 0]}>
              <sphereGeometry args={[0.22, 20, 14]} />
              <meshStandardMaterial color={tint} emissive={tint} emissiveIntensity={0.5} />
            </mesh>
          </group>
        )}
        <Label
          position={[0, size[1] + (world === 'bits' ? 1.45 : 0.55), 0]}
          tone={demo ? 'violet' : done ? 'gold' : unlocked ? 'default' : 'dim'}
          size="sm"
        >
          <span className="mono">{lesson.kind === 'sandbox' ? '沙盒' : lesson.id}</span>
        </Label>
        {hovered ? (
          <Label position={[0, size[1] + (world === 'bits' ? 2.25 : 1.32), 0]} tone="accent">
            {lesson.title}
          </Label>
        ) : null}
      </group>
      {current ? <PulseRing position={[0, 0.02, 0]} color={color} radius={big ? 1.4 : 1.05} loop={1.6} /> : null}
    </group>
  );
}

export function WorldScene({
  world,
  lessons,
  completions,
  unlockMode,
  currentId,
  hovered,
  onHover,
  onOpen,
}: {
  world: WorldMeta;
  lessons: readonly LessonMeta[];
  completions: Readonly<Record<string, CompletionRecord>>;
  unlockMode: UnlockMode;
  currentId: string | null;
  hovered: string | null;
  onHover: (id: string | null) => void;
  onOpen: (id: string) => void;
}) {
  useEffect(
    () => () => {
      document.body.style.cursor = '';
    },
    []
  );
  const color = COLORS.world[world.id];
  const positions = useMemo(() => lessons.map((_, i) => positionFor(world.id, i, lessons.length)), [lessons, world.id]);
  const links = useMemo(
    () =>
      nodesFor(world.id, lessons.length).map(([from, to]) => {
        const a = positions[from],
          b = positions[to];
        const points: V3[] = [[a[0], a[1] + 0.32, a[2]]];
        if (world.id === 'logic' && a[0] !== b[0] && a[2] !== b[2]) points.push([a[0], a[1] + 0.32, b[2]]);
        points.push([b[0], b[1] + 0.32, b[2]]);
        return { from, to, points };
      }),
    [world.id, positions, lessons.length]
  );
  return (
    <group>
      <DieFloor size={48} y={-1.04} color={color} />
      <Machine world={world.id} points={positions} focus={lessons.findIndex((l) => l.id === (hovered ?? currentId))} />
      {links.map(({ from, to, points }) => {
        const active = Boolean(completions[lessons[from].id]) || [lessons[from].id, lessons[to].id].includes(hovered ?? currentId ?? '');
        return <FlowPath key={from + ':' + to} points={points} color={color} active={active} radius={0.036} packets={2} speed={0.68} />;
      })}
      {lessons.map((l, i) => (
        <LessonNode
          key={l.id}
          lesson={l}
          position={positions[i]}
          color={color}
          done={Boolean(completions[l.id])}
          world={world.id}
          demo={Boolean(completions[l.id] && completions[l.id].origin !== 'user')}
          unlocked={isLessonUnlocked(l, completions, unlockMode)}
          current={currentId === l.id}
          hovered={hovered === l.id}
          onHover={onHover}
          onOpen={onOpen}
        />
      ))}
    </group>
  );
}
