import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

/*
 * Shared scene effects for the cpu world: a camera that follows the action without fighting the
 * player, and a clock for level-specific pass shows.
 */

/**
 * Glides the orbit target to `point` whenever `key` changes (one machine step, one clock) — only on
 * that change, so entering the level or flipping `enabled` never moves the camera by itself.
 * Keeps the player's zoom unless `distance` is given; skips while the player is dragging and
 * when motion is reduced. Never runs on mount, so intros and level entry keep their camera.
 */
export function useFollowFocus(point: V3 | null, key: unknown, enabled: boolean, distance?: number): void {
  const lastKey = useRef(key);
  const live = useRef({ point, enabled, distance });
  live.current = { point, enabled, distance };
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    const { point: p, enabled: on, distance: d } = live.current;
    if (!on || !p || stageBridge.motionReduced()) return;
    const cam = useStageCamera.getState();
    const c = cam.controls;
    if (!c || c.currentAction !== 0) return;
    cam.focusPoint(p, d ?? c.distance);
  }, [key]);
}

/** Seconds since the level was passed (-1 while not passed). Read it inside `useFrame`. */
export function usePassClock(passed: boolean) {
  const t = useRef(-1);
  useFrame((_, dt) => {
    if (!passed) t.current = -1;
    else t.current = t.current < 0 ? 0 : t.current + dt;
  });
  return t;
}
