import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { COLORS, Label } from '../../../platform/three/primitives.tsx';
import type { HuffTree } from '../engine/compression.ts';
import { rootOf } from '../levels/D05.runtime.ts';

/** Project the moving tree into screen coordinates. A branch can be picked up by any
 * child, but the two whole roots are always what gets merged by the regular pick action. */
export function useForestDrag(roots: readonly HuffTree[], nodes: RefObject<Map<number, THREE.Group>>, selected: number | null, pick?: (id: number) => void) {
  const { camera, gl } = useThree();
  const ghost = useRef<THREE.Group>(null);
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
    const c = useStageCamera.getState().controls;
    const enabled = c?.enabled;
    if (c) c.enabled = false;
    const { clientX: x, clientY: y, pointerId } = e;
    const screen = new THREE.Vector3();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), e.point);
    const ray = new THREE.Raycaster();
    const cursor = new THREE.Vector2();
    let target: HuffTree | null = null;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || (!moved.current && Math.hypot(ev.clientX - x, ev.clientY - y) < 5)) return;
      moved.current = true;
      const box = gl.domElement.getBoundingClientRect();
      const px = ev.clientX - box.left;
      const py = ev.clientY - box.top;
      let nearest: HuffTree | null = null;
      let best = Math.min(48, box.height * 0.05);
      if (document.elementFromPoint(ev.clientX, ev.clientY) === gl.domElement) {
        for (const [nodeId, g] of nodes.current) {
          g.getWorldPosition(screen).project(camera);
          const d = Math.hypot(px - (screen.x + 1) * box.width / 2, py - (1 - screen.y) * box.height / 2);
          if (d >= best || Math.abs(screen.z) > 1) continue;
          const root = rootOf(roots, nodeId);
          if (!root || root === source) continue;
          best = d;
          nearest = root;
        }
      }
      if (nearest !== target) {
        target = nearest;
        if (target) sfx('tick', { gain: 0.45 });
        setSnap(target ? { id: target.id, sum: source.weight + target.weight } : null);
      }
      if (!ghost.current) return;
      ghost.current.visible = true;
      if (target) {
        nodes.current.get(target.id)?.getWorldPosition(ghost.current.position);
        ghost.current.position.y += 0.65;
      } else {
        ray.setFromCamera(cursor.set(px / box.width * 2 - 1, 1 - py / box.height * 2), camera);
        ray.ray.intersectPlane(plane, ghost.current.position);
      }
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('blur', abort);
      window.removeEventListener('keydown', key);
      cancel.current = null;
      if (ghost.current) ghost.current.visible = false;
      if (c && enabled && c === useStageCamera.getState().controls) c.enabled = true;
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
  return {
    start,
    moved,
    target: snap?.id,
    preview: (
      <group ref={ghost} visible={false}>
        <mesh>
          <boxGeometry args={[0.68, 0.38, 0.68]} />
          <meshStandardMaterial metalness={0.6} roughness={0.24} color={COLORS.ink} emissive={snap ? COLORS.green : COLORS.gold} transparent opacity={0.65} depthWrite={false} />
        </mesh>
        {snap && <Label position={[0, 0.8, 0]} tone="green">松开合并成 {snap.sum}</Label>}
      </group>
    ),
  };
}
