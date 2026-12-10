import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CompletionRecord, LessonMeta, UnlockMode, WorldMeta } from '../contracts.ts';
import { isLessonUnlocked } from '../contracts.ts';
import { COLORS, ChipBlock, DieFloor, FlowPath, Label, PulseRing, type V3 } from '../three/primitives.tsx';

const PER_ROW = 5;
const SPACING_X = 3.2;
const SPACING_Z = 3.4;

/** Serpentine layout: rows alternate direction like a routed circuit trace. */
export function lessonPosition(index: number, total: number): V3 {
  const row = Math.floor(index / PER_ROW);
  const col = index % PER_ROW;
  const rows = Math.ceil(total / PER_ROW);
  const x = (row % 2 === 0 ? col : PER_ROW - 1 - col) - (PER_ROW - 1) / 2;
  return [x * SPACING_X, 0, (row - (rows - 1) / 2) * SPACING_Z];
}

function LessonNode({
  lesson,
  position,
  color,
  done,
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
  unlocked: boolean;
  current: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onOpen: (id: string) => void;
}) {
  const big = lesson.flagship || lesson.kind === 'sandbox';
  const size: V3 = big ? [1.7, 0.5, 1.7] : [1.2, 0.36, 1.2];
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    const lift = hovered ? 0.35 : current ? 0.12 + Math.sin(state.clock.elapsedTime * 2.2) * 0.08 : 0;
    g.position.y += (lift - g.position.y) * 0.15;
  });
  const tint = done ? COLORS.gold : unlocked ? color : '#363b66';
  return (
    <group position={[...position]}>
      <group ref={ref}>
        <ChipBlock
          position={[0, size[1] / 2, 0]}
          size={size}
          color={tint}
          glow={done ? 0.9 : unlocked ? (hovered ? 1 : current ? 0.7 : 0.3) : 0}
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
        />
        <Label position={[0, size[1] + 0.55, 0]} tone={done ? 'gold' : unlocked ? 'default' : 'dim'} size="sm">
          <span className="mono">{lesson.kind === 'sandbox' ? '沙盒' : lesson.id}</span>
        </Label>
        {hovered ? (
          <Label position={[0, size[1] + 1.25, 0]} tone="accent">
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
  const color = COLORS.world[world.id];
  const positions = useMemo(() => lessons.map((_, i) => lessonPosition(i, lessons.length)), [lessons]);
  const rows = Math.ceil(lessons.length / PER_ROW);
  return (
    <group>
      <DieFloor size={44} y={-0.02} color={color} />
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[PER_ROW * SPACING_X + 3, rows * SPACING_Z + 3]} />
        <meshStandardMaterial color={COLORS.oxide} metalness={0.6} roughness={0.5} transparent opacity={0.9} />
      </mesh>
      {positions.slice(0, -1).map((p, i) => {
        const a = p;
        const b = positions[i + 1];
        const active = Boolean(completions[lessons[i].id]);
        const pts: V3[] = a[2] === b[2] ? [[a[0], 0.08, a[2]], [b[0], 0.08, b[2]]] : [[a[0], 0.08, a[2]], [a[0], 0.08, b[2]], [b[0], 0.08, b[2]]];
        return <FlowPath key={i} points={pts} color={active ? COLORS.gold : color} active={active} radius={0.04} packets={2} speed={0.8} />;
      })}
      {lessons.map((l, i) => (
        <LessonNode
          key={l.id}
          lesson={l}
          position={positions[i]}
          color={color}
          done={Boolean(completions[l.id])}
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
