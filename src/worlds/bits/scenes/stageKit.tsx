import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { leanTarget, type Vec3 } from './stageMath.ts';

/*
 * Small R3F helpers shared by the bits flagship scenes: dragging on a horizontal plane without
 * the orbit camera stealing the gesture, and a camera that leans towards the action.
 */

export interface LevelCamera {
  readonly position: Vec3;
  readonly target: Vec3;
}

export function cameraDistance(cam: LevelCamera): number {
  return Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2]);
}

/**
 * Starts a drag on pointer-down: suspends the orbit controls (so the gesture is ours, not a
 * camera orbit), then reports every pointer move projected onto the plane y = `planeY` until
 * the button is released. Returns the pointer-down handler and a ref telling whether a drag
 * is running.
 */
export function usePlaneDrag(onMove: (p: THREE.Vector3, first: boolean) => void, onEnd?: () => void) {
  const { camera, gl } = useThree();
  const cb = useRef({ onMove, onEnd });
  cb.current = { onMove, onEnd };
  const dragging = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const tmp = useMemo(() => ({ ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit: new THREE.Vector3() }), []);
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    (e: ThreeEvent<PointerEvent>, planeY: number) => {
      if (e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      stop.current?.();
      const controls = useStageCamera.getState().controls;
      const wasEnabled = controls?.enabled ?? false;
      if (controls) controls.enabled = false;
      tmp.plane.constant = -planeY;
      dragging.current = true;
      const move = (ev: PointerEvent) => {
        const r = gl.domElement.getBoundingClientRect();
        tmp.ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        tmp.ray.setFromCamera(tmp.ndc, camera);
        if (tmp.ray.ray.intersectPlane(tmp.plane, tmp.hit)) cb.current.onMove(tmp.hit, false);
      };
      const end = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (controls && wasEnabled && useStageCamera.getState().controls === controls) controls.enabled = true;
        dragging.current = false;
        stop.current = null;
        cb.current.onEnd?.();
      };
      stop.current = end;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      if (e.ray.intersectPlane(tmp.plane, tmp.hit)) cb.current.onMove(tmp.hit, true);
    },
    [camera, gl, tmp]
  );
  return { start, dragging };
}

/**
 * Camera that follows the action: `follow(point)` glides the orbit target towards `point`
 * (leaning from the level's framing) at a fixed distance; `home()` returns to the level view.
 * Ignored outside play / result (never interrupts the intro) and while `hold()` is true.
 */
export function useFollowCamera(cam: LevelCamera, centre: Vec3, phase: LevelViewProps<unknown, unknown>['phase'], hold?: () => boolean) {
  const live = useRef({ phase, hold });
  live.current = { phase, hold };
  const base = useRef(cam);
  base.current = cam;
  const allowed = () => (live.current.phase === 'play' || live.current.phase === 'result') && !live.current.hold?.();
  const follow = useCallback(
    (point: Vec3, lean = 0.45, distanceScale = 0.94) => {
      if (!allowed()) return;
      const t = leanTarget(base.current.target, centre, point, lean);
      useStageCamera.getState().focusPoint(t, cameraDistance(base.current) * distanceScale);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [centre[0], centre[1], centre[2]]
  );
  const home = useCallback(() => {
    if (!allowed()) return;
    useStageCamera.getState().focus(base.current.position, base.current.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { follow, home };
}

/** Runs `fn` when `key` changes after mount (not on the first render). */
export function useOnChange(key: unknown, fn: () => void) {
  const prev = useRef(key);
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => {
    if (Object.is(prev.current, key)) return;
    prev.current = key;
    f.current();
  }, [key]);
}

export function motionReduced(): boolean {
  return stageBridge.motionReduced();
}
