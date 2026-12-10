import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { COLORS, glowColor, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import type { Segment } from '../engine/scheduler.ts';

/** Process colours (violet is reserved for auto-solve). Mirrors PROC_CSS in ui/OsKit.tsx. */
export const PROC_COLORS: readonly string[] = [COLORS.gold, COLORS.cyan, COLORS.green, COLORS.world.algo, COLORS.world.ai, COLORS.world.cpu];

export function procColor(i: number): string {
  return PROC_COLORS[((i % PROC_COLORS.length) + PROC_COLORS.length) % PROC_COLORS.length];
}

/** Flat glowing arc in the XY plane, measured clockwise from 12 o'clock (radians). */
export function Arc({ from, to, inner, outer, color, strength = 1.6, opacity = 1, z = 0 }: { from: number; to: number; inner: number; outer: number; color: string; strength?: number; opacity?: number; z?: number }) {
  const len = Math.max(0.0005, to - from);
  const start = Math.PI / 2 - to;
  const col = useMemo(() => glowColor(color, strength), [color, strength]);
  return (
    <mesh position={[0, 0, z]}>
      <ringGeometry args={[inner, outer, Math.max(2, Math.ceil(len * 24)), 1, start, len]} />
      <meshBasicMaterial color={col} toneMapped={false} transparent={opacity < 1} opacity={opacity} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** A quantity that eases toward `target` every frame (instant under reduced motion). */
export function useEased(target: number, speed = 6): MutableRefObject<number> {
  const v = useRef(target);
  const reduced = prefersReducedMotion();
  useFrame((_, dt) => {
    v.current = reduced ? target : v.current + (target - v.current) * Math.min(1, dt * speed);
  });
  return v;
}

/** A group that glides to `position` instead of jumping. */
export function Glide({ position, children, speed = 5 }: { position: V3; children: ReactNode; speed?: number }) {
  const ref = useRef<THREE.Group>(null);
  const reduced = prefersReducedMotion();
  const target = useMemo(() => new THREE.Vector3(...position), [position[0], position[1], position[2]]);
  useLayoutEffect(() => {
    if (ref.current && ref.current.userData.placed !== true) {
      ref.current.position.copy(target);
      ref.current.userData.placed = true;
    }
  }, [target]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (reduced) g.position.copy(target);
    else g.position.lerp(target, Math.min(1, dt * speed));
  });
  return <group ref={ref}>{children}</group>;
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

/** Animated 0→1 sweep that restarts whenever `trigger` changes. */
export function useSweep(trigger: unknown, seconds: number, startDone = false): MutableRefObject<number> {
  const p = useRef(startDone ? 1 : 0);
  const reduced = prefersReducedMotion();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    p.current = reduced ? 1 : 0;
  }, [trigger, reduced]);
  useFrame((_, dt) => {
    if (p.current < 1) p.current = Math.min(1, p.current + dt / seconds);
  });
  return p;
}
