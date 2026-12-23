import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { useStageCamera } from '../three/Stage.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import { rideView } from './ride.ts';
import { SHELF } from './Shelf.tsx';
import { placeEye, type Look } from './view.ts';

/** Where the visitor is along the line, and where the last push sends them. */
export interface Ride {
  s: number;
  goal: number;
}

/**
 * Breathing camera with a little parallax. By the rails it follows the ride and drags belong to the
 * tram; over the whole table the first drag or pinch hands it to the visitor until `look` changes.
 */
export function AtlasRig({ look, ride, turn, held, onHold }: { look: Look; ride: RefObject<Ride>; /** Changes when the view is asked for again. */ turn: number; held: boolean; onHold: () => void }) {
  const controls = useStageCamera((s) => s.controls);
  const [s] = useState(() => ({ eye: new THREE.Vector3(), target: new THREE.Vector3(), goal: new THREE.Vector3(), aim: new THREE.Vector3(), t: 0, live: false, since: 0 }));
  const hold = useRef(onHold);
  hold.current = onHold;
  const free = look === 'table';
  useEffect(() => {
    if (!controls) return;
    if (!free) {
      controls.enabled = false;
      return () => void (controls.enabled = true);
    }
    const mine = () => hold.current();
    controls.addEventListener('control', mine);
    return () => controls.removeEventListener('control', mine);
  }, [controls, free]);
  useEffect(() => {
    s.live = false;
    s.since = 0;
  }, [look, turn, held, s]);
  useFrame(({ pointer, size }, raw) => {
    const r = ride.current!;
    const still = stageBridge.motionReduced(), dt = Math.min(raw, 0.05);
    r.s = still ? r.goal : THREE.MathUtils.damp(r.s, r.goal, 4.6, dt);
    if (!controls || held || stageBridge.transfer().phase === 'out') {
      s.live = false;
      return;
    }
    if (!s.live) {
      controls.getPosition(s.eye, false);
      controls.getTarget(s.target, false);
      s.live = true;
    }
    s.t += dt;
    s.since += dt;
    const aspect = size.width / size.height;
    if (look === 'ride') rideView(r.s, aspect, s.goal, s.aim);
    else placeEye(look, aspect, s.goal, s.aim);
    if (!still) {
      const near = look === 'table' ? 1 : look === 'ride' ? 0.26 : 0.4;
      s.goal.x += (pointer.x * 1.5 + Math.sin(s.t * 0.16) * 0.9) * near;
      s.goal.y += (pointer.y * 0.9 + Math.sin(s.t * 0.21) * 0.5) * near;
      if (look === 'shelf') {
        // the shelf is wider than the window up close: look along it with the pointer
        const x = pointer.x * SHELF.w * 0.17;
        s.goal.x += x;
        s.aim.x += x;
      }
    }
    // a slow start and a firm hold: long moves glide, the ride itself does not trail behind the tram
    const k = still ? 1 : 1 - Math.exp(-(look === 'ride' ? 2.2 + 7 * THREE.MathUtils.smoothstep(s.since, 1, 2.6) : 3.4) * dt);
    s.eye.lerp(s.goal, k);
    s.target.lerp(s.aim, k);
    void controls.setLookAt(s.eye.x, s.eye.y, s.eye.z, s.target.x, s.target.y, s.target.z, false);
  });
  return null;
}
