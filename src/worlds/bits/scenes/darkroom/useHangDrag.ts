import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useStageCamera } from '../../../../platform/three/Stage.tsx';
import type { HuffTree } from '../../engine/compression.ts';
import { rootOf } from '../../levels/D05.runtime.ts';

/** Where the hand holds each hanging piece, in world space. Kept current by the scene. */
export type Grips = ReadonlyMap<number, THREE.Vector3>;

export interface Held {
  readonly root: number;
  /** How far the hand has carried it, in scene units. */
  readonly by: THREE.Vector3;
}

/**
 * Carrying one hanging group to another. A branch may be taken by any of its pieces, but whole
 * groups are what gets joined, through the same two picks that a click makes.
 */
export function useHangDrag(roots: readonly HuffTree[], grips: RefObject<Grips>, selected: number | null, pick?: (id: number) => void) {
  const { camera, gl } = useThree();
  const held = useRef<Held | null>(null);
  const [snap, setSnap] = useState<{ id: number; sum: number } | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const moved = useRef(false);
  useLayoutEffect(() => () => cancel.current?.(), [roots, selected, Boolean(pick)]);

  const start = (e: ThreeEvent<PointerEvent>, id: number) => {
    if (!pick || !e.isPrimary || e.button !== 0 || cancel.current) return;
    e.stopPropagation();
    moved.current = false;
    const source = rootOf(roots, id);
    if (!source || roots.length < 2) return;
    const controls = useStageCamera.getState().controls;
    const enabled = controls?.enabled;
    if (controls) controls.enabled = false;
    const { clientX: x, clientY: y, pointerId } = e;
    const from = e.point.clone();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -from.z);
    const ray = new THREE.Raycaster();
    const cursor = new THREE.Vector2();
    const screen = new THREE.Vector3();
    const hand = new THREE.Vector3();
    const grip: Held = { root: source.id, by: new THREE.Vector3() };
    let target: HuffTree | null = null;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || (!moved.current && Math.hypot(ev.clientX - x, ev.clientY - y) < 5)) return;
      if (!moved.current) sfx('press', { gain: 0.5 });
      moved.current = true;
      const box = gl.domElement.getBoundingClientRect();
      const px = ev.clientX - box.left;
      const py = ev.clientY - box.top;
      let nearest: HuffTree | null = null;
      let best = Math.min(48, box.height * 0.05);
      if (document.elementFromPoint(ev.clientX, ev.clientY) === gl.domElement) {
        for (const [nodeId, at] of grips.current) {
          const root = rootOf(roots, nodeId);
          if (!root || root === source) continue;
          screen.copy(at).project(camera);
          const d = Math.hypot(px - ((screen.x + 1) * box.width) / 2, py - ((1 - screen.y) * box.height) / 2);
          if (d >= best || Math.abs(screen.z) > 1) continue;
          best = d;
          nearest = root;
        }
      }
      if (nearest !== target) {
        target = nearest;
        if (target) sfx('tick', { gain: 0.45 });
        setSnap(target ? { id: target.id, sum: source.weight + target.weight } : null);
      }
      ray.setFromCamera(cursor.set((px / box.width) * 2 - 1, 1 - (py / box.height) * 2), camera);
      if (ray.ray.intersectPlane(plane, hand)) grip.by.copy(hand).sub(from);
      held.current = grip;
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('blur', abort);
      window.removeEventListener('keydown', key);
      cancel.current = null;
      held.current = null;
      if (controls && enabled && controls === useStageCamera.getState().controls) controls.enabled = true;
      setSnap(null);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') cancel.current?.();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      move(ev);
      end();
      if (!target) return;
      // Clear an unrelated previous selection before picking this pair.
      if (selected !== null && selected !== source.id) pick(selected);
      if (selected !== source.id) pick(source.id);
      pick(target.id);
    };
    const abort = () => {
      moved.current = true;
      end();
    };
    cancel.current = abort;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('blur', abort);
    window.addEventListener('keydown', key);
  };
  return { start, moved, held, snap };
}
