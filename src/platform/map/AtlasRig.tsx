import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useStageCamera } from '../three/Stage.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import { placeEye, type Look } from './view.ts';

/** Breathing camera with a little parallax. The first drag or pinch hands it to the visitor until `look` changes. */
export function AtlasRig({ look, turn, held, onHold }: { look: Look; /** Changes when the view is asked for again. */ turn: number; held: boolean; onHold: () => void }) {
  const controls = useStageCamera((s) => s.controls);
  const [s] = useState(() => ({ eye: new THREE.Vector3(), target: new THREE.Vector3(), goal: new THREE.Vector3(), aim: new THREE.Vector3(), t: 0, live: false }));
  const hold = useRef(onHold);
  hold.current = onHold;
  useEffect(() => {
    if (!controls) return;
    const mine = () => hold.current();
    controls.addEventListener('control', mine);
    return () => controls.removeEventListener('control', mine);
  }, [controls]);
  useEffect(() => {
    s.live = false;
  }, [look, turn, held, s]);
  useFrame(({ pointer, size }, raw) => {
    if (!controls || held || stageBridge.transfer().phase === 'out') {
      s.live = false;
      return;
    }
    const still = stageBridge.motionReduced(), dt = Math.min(raw, 0.05);
    if (!s.live) {
      controls.getPosition(s.eye, false);
      controls.getTarget(s.target, false);
      s.live = true;
    }
    s.t += dt;
    placeEye(look, size.width / size.height, s.goal, s.aim);
    if (!still) {
      const near = look === 'table' ? 1 : 0.4;
      s.goal.x += (pointer.x * 1.5 + Math.sin(s.t * 0.16) * 0.9) * near;
      s.goal.y += (pointer.y * 0.9 + Math.sin(s.t * 0.21) * 0.5) * near;
    }
    const k = still ? 1 : 1 - Math.exp(-3.4 * dt);
    s.eye.lerp(s.goal, k);
    s.target.lerp(s.aim, k);
    void controls.setLookAt(s.eye.x, s.eye.y, s.eye.z, s.target.x, s.target.y, s.target.z, false);
  });
  return null;
}
