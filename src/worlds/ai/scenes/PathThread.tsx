import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { COLORS, Label, glowColor, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

const RADIAL = 8;
const PER_EDGE = 18;
const DURATION = 2.2;

/**
 * A gold thread drawn along a polyline (a search tree's solution path): when `play` turns on, a
 * bright bead runs from the first point to the last, laying the tube behind it, and each node it
 * passes gets its step number. Always mounted (opacity 0 when idle) so playing never compiles a
 * material mid-level.
 */
export function PathThread({ points, play, radius = 0.06 }: { points: readonly V3[]; play: boolean; radius?: number }) {
  const n = points.length;
  const key = points.map((p) => p.join(',')).join(';');
  const { geom, curve, tubular } = useMemo(() => {
    if (n < 2) return { geom: new THREE.SphereGeometry(0.01, 4, 4), curve: null, tubular: 0 };
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < n; i += 1) path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])));
    const tubularSegments = (n - 1) * PER_EDGE;
    return { geom: new THREE.TubeGeometry(path, tubularSegments, radius, RADIAL, false), curve: path, tubular: tubularSegments };
  }, [key, radius]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geom.dispose(), [geom]);

  const tube = useRef<THREE.Mesh>(null);
  const head = useRef<THREE.Mesh>(null);
  const t = useRef(0);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const [reached, setReached] = useState(0);
  const reachedRef = useRef(0);
  useEffect(() => {
    t.current = play && stageBridge.motionReduced() ? 1 : 0;
    reachedRef.current = 0;
    setReached(0);
    if (!play || n < 2) return;
    // the camera glides (same distance, same direction) to centre the path it is about to draw
    const cam = useStageCamera.getState();
    const mid = points.reduce((acc, p) => [acc[0] + p[0] / n, acc[1] + p[1] / n, acc[2] + p[2] / n] as [number, number, number], [0, 0, 0] as [number, number, number]);
    cam.focusPoint(mid, cam.controls?.distance);
  }, [play, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => {
    const m = tube.current;
    const h = head.current;
    if (!m || !h) return;
    const tm = m.material as THREE.MeshBasicMaterial;
    const hm = h.material as THREE.MeshBasicMaterial;
    if (!play || !curve) {
      tm.opacity = 0;
      hm.opacity = 0;
      geom.setDrawRange(0, Infinity);
      return;
    }
    if (t.current < 1) t.current = Math.min(1, t.current + dt / DURATION);
    // ease in-out so the bead leaves the root gently and lands softly on the goal
    const u = t.current < 0.5 ? 2 * t.current * t.current : 1 - (-2 * t.current + 2) ** 2 / 2;
    geom.setDrawRange(0, Math.max(1, Math.floor(u * tubular)) * RADIAL * 6);
    tm.opacity = 0.95;
    curve.getPointAt(Math.min(1, u), tmp);
    h.position.copy(tmp);
    const pulse = stageBridge.motionReduced() ? 1 : 1 + 0.25 * Math.sin(performance.now() / 160);
    h.scale.setScalar(t.current < 1 ? 1 : pulse);
    hm.opacity = 1;
    const r = Math.floor(u * (n - 1) + 1e-6);
    if (r !== reachedRef.current) {
      reachedRef.current = r;
      setReached(r);
    }
  });

  return (
    <group>
      <mesh ref={tube} geometry={geom} renderOrder={2}>
        <meshBasicMaterial color={glowColor(COLORS.gold, 2.4)} toneMapped={false} transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={head} renderOrder={3}>
        <sphereGeometry args={[radius * 2.6, 18, 18]} />
        <meshBasicMaterial color={glowColor(COLORS.gold, 3.2)} toneMapped={false} transparent opacity={0} depthWrite={false} />
      </mesh>
      {play
        ? points.slice(1, reached + 1).map((p, i) => (
            <Label key={i} position={[p[0], p[1] + 0.55, p[2]]} size="sm" tone={i === n - 2 ? 'green' : 'gold'}>
              {i === n - 2 ? `第 ${i + 1} 步 · 到达` : `第 ${i + 1} 步`}
            </Label>
          ))
        : null}
    </group>
  );
}
