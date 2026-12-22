import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useRef, useState } from 'react';
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { sfx } from '../audio/sfx.ts';
import { useStageCamera } from './Stage.tsx';
import type { V3 } from './primitives.tsx';

interface Gesture {
  /** World plane of the dial, slider or patch board. */
  plane: Plane;
  move(point: Vector3): void;
  finish(committed: boolean): void;
}

/** Only one pointer owns an instrument. Capture is also released on navigation, blur and Escape. */
export function useBenchDrag(active: boolean) {
  const { gl, camera } = useThree();
  const cancel = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => cancel.current?.(), [active, camera, gl]);

  return (event: ThreeEvent<PointerEvent>, gesture: Gesture) => {
    if (!active || event.button !== 0 || !event.isPrimary || cancel.current) return;
    event.stopPropagation();
    const { pointerId } = event;
    const canvas = gl.domElement;
    const controls = useStageCamera.getState().controls;
    const restore = controls?.enabled;
    if (controls) {
      controls.stop();
      controls.enabled = false;
    }
    canvas.setPointerCapture(pointerId);
    const ray = new Raycaster();
    const cursor = new Vector2();
    const point = new Vector3();
    const update = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      cursor.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
      ray.setFromCamera(cursor, camera);
      if (ray.ray.intersectPlane(gesture.plane, point)) gesture.move(point);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId === pointerId) update(e);
    };
    const finish = (commit: boolean, detached = false) => {
      cancel.current = null;
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('lostpointercapture', abort);
      canvas.removeEventListener('pointercancel', abort);
      window.removeEventListener('blur', abort);
      window.removeEventListener('keydown', key);
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      if (controls && restore && controls === useStageCamera.getState().controls) controls.enabled = true;
      if (!detached) gesture.finish(commit);
    };
    const abort = (e?: Event) => {
      if (e instanceof PointerEvent && e.pointerId !== pointerId) return;
      finish(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') abort();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      update(e);
      // let go over a panel is a change of mind; a label that belongs to the picture is not a panel
      const over = document.elementFromPoint(e.clientX, e.clientY);
      finish(over === canvas || !!over?.closest('[data-on-stage]'));
    };
    cancel.current = () => finish(false, true);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('lostpointercapture', abort);
    canvas.addEventListener('pointercancel', abort);
    window.addEventListener('blur', abort);
    window.addEventListener('keydown', key);
    update(event.nativeEvent);
  };
}

interface Socket {
  point: V3;
}

/** Target points and the preview use the same local coordinates, including on a scaled board. */
export function usePatchCable<T extends Socket>(active: boolean, scale = 1) {
  const start = useBenchDrag(active);
  const [wire, setWire] = useState<{ source: V3; tip: V3; target?: T } | null>(null);
  useLayoutEffect(() => {
    if (!active) setWire(null);
  }, [active]);
  const plug = (e: ThreeEvent<PointerEvent>, source: V3, targets: readonly T[], snap: number, connect: (to: T) => void) => {
    let target: T | undefined;
    start(e, {
      plane: new Plane(new Vector3(0, 1, 0), -scale * source[1]),
      move(point) {
        const x = point.x / scale;
        const z = point.z / scale;
        let next: T | undefined;
        let distance = snap;
        for (const port of targets) {
          const d = Math.hypot(x - port.point[0], z - port.point[2]);
          if (d < distance) {
            distance = d;
            next = port;
          }
        }
        if (next && next !== target) sfx('tick', { gain: 0.45 });
        target = next;
        setWire({ source, target, tip: target?.point ?? [x, source[1], z] });
      },
      finish(commit) {
        setWire(null);
        if (commit && target) {
          connect(target);
          sfx('relay');
        }
      },
    });
  };
  return { plug, wire };
}
