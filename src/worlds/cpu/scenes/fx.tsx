import { useEffect, useRef } from 'react';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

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
