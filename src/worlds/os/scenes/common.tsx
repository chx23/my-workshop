import { useFrame } from '@react-three/fiber';
import { useRef, type MutableRefObject } from 'react';
import type * as THREE from 'three';
import { COLORS, Label, type V3 } from '../../../platform/three/primitives.tsx';
import type { Segment } from '../engine/scheduler.ts';

/** Process colours (violet is reserved for auto-solve). Mirrors PROC_CSS in ui/OsKit.tsx. */
const PROC_COLORS: readonly string[] = [COLORS.gold, COLORS.cyan, COLORS.green, COLORS.world.algo, COLORS.world.ai, COLORS.world.cpu];

function procColor(i: number): string {
  return PROC_COLORS[((i % PROC_COLORS.length) + PROC_COLORS.length) % PROC_COLORS.length];
}

/**
 * One Gantt lane laid on the floor along +x. Segments grow in as `progress` (0..1 of `span`)
 * sweeps past them; run blocks are coloured by process, switches coral, idle dark.
 */
export function GanttLane({
  segments,
  span,
  width,
  position,
  pidIndex,
  progress,
  labels = true,
  height = 0.35,
}: {
  segments: readonly Segment[];
  span: number;
  width: number;
  position: V3;
  pidIndex: (pid: string) => number;
  progress: MutableRefObject<number>;
  labels?: boolean;
  height?: number;
}) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const k = width / Math.max(1, span);
  useFrame(() => {
    const now = progress.current * span;
    segments.forEach((s, i) => {
      const m = refs.current[i];
      if (!m) return;
      const shown = Math.max(0, Math.min(s.end, now) - s.start);
      m.visible = shown > 0;
      m.scale.x = Math.max(0.0001, shown * k);
      m.position.x = s.start * k + (shown * k) / 2;
    });
  });
  return (
    <group position={[...position]}>
      <mesh position={[width / 2, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width + 0.2, 0.8]} />
        <meshBasicMaterial color={COLORS.oxide} transparent opacity={0.7} />
      </mesh>
      {segments.map((s, i) => {
        const color = s.kind === 'switch' ? COLORS.coral : s.kind === 'idle' ? COLORS.bit0 : procColor(pidIndex(s.pid ?? ''));
        const h = s.kind === 'run' ? height : s.kind === 'switch' ? height * 0.6 : 0.06;
        return (
          <mesh key={i} ref={(m) => (refs.current[i] = m)} position={[s.start * k, h / 2, 0]} visible={false}>
            <boxGeometry args={[1, h, 0.56]} />
            <meshStandardMaterial color={COLORS.oxide2} emissive={color} emissiveIntensity={s.kind === 'idle' ? 0.2 : 0.75} metalness={0.3} roughness={0.5} />
          </mesh>
        );
      })}
      {labels
        ? segments
            .filter((s) => s.kind === 'run' && (s.end - s.start) * k > 0.42)
            .map((s, i) => (
              <Label key={`l${i}`} position={[((s.start + s.end) / 2) * k, height + 0.25, 0]} size="sm" tone="dim">
                <span className="mono">{s.pid}</span>
              </Label>
            ))
        : null}
    </group>
  );
}
