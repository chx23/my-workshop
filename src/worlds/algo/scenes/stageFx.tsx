import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { leanPoint, type Vec3 } from './stageMath.ts';

/*
 * Camera that follows the action in the algo flagship scenes. `follow(point)` glides the orbit
 * target part of the way from the level's framing towards `point`; `home()` returns to the
 * level view. It never runs during the intro, while the player holds a camera drag, or for a
 * moment after they orbited / zoomed themselves.
 */

export interface LevelCamera {
  readonly position: Vec3;
  readonly target: Vec3;
}

const dist = (c: LevelCamera) => Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]);

export function useFollowCam(cam: LevelCamera, phase: LevelViewProps<unknown, unknown>['phase']) {
  const { gl } = useThree();
  const live = useRef(phase);
  live.current = phase;
  const user = useRef({ down: false, x: 0, y: 0, moved: false, last: -1e9 });
  const lastPoint = useRef<Vec3 | null>(null);

  useEffect(() => {
    const el = gl.domElement;
    const u = user.current;
    const down = (e: PointerEvent) => Object.assign(u, { down: true, x: e.clientX, y: e.clientY, moved: false });
    const move = (e: PointerEvent) => {
      if (u.down && Math.hypot(e.clientX - u.x, e.clientY - u.y) > 5) u.moved = true;
    };
    const up = () => {
      if (u.down && u.moved) u.last = performance.now();
      u.down = false;
    };
    const wheel = () => (u.last = performance.now());
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, [gl]);

  const allowed = () => {
    const u = user.current;
    return (live.current === 'play' || live.current === 'result') && !(u.down && u.moved) && performance.now() - u.last > 1500;
  };

  const follow = useCallback(
    (point: Vec3, lean = 0.4, distanceScale = 0.92) => {
      if (!allowed()) return;
      const t = leanPoint(cam.target, point, lean);
      const p = lastPoint.current;
      if (p && Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]) < 0.04) return;
      lastPoint.current = t;
      useStageCamera.getState().focusPoint(t, dist(cam) * distanceScale);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam]
  );

  const home = useCallback(() => {
    if (!allowed()) return;
    lastPoint.current = null;
    useStageCamera.getState().focus(cam.position, cam.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  return { follow, home };
}

export const motionReduced = () => stageBridge.motionReduced();
