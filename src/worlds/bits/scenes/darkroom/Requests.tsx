import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { RUN_LENGTH, type AccessRun, type StorageId } from '../../engine/storage.ts';
import { D06_CACHE } from '../../levels/D06.runtime.ts';
import { BUILDING_Z, FLOOR, NS_PER_SECOND, SHAFT, SIDE_X, floorY, momentAt, queuePoint, tripDepth, type RunMoment } from './geometry.ts';
import { BEAM } from './layout.ts';
import { LIT } from './parts.tsx';

const bead = new THREE.SphereGeometry(0.135, 18, 14);
const beadMaterial = new THREE.MeshPhysicalMaterial({ color: '#efe6d2', roughness: 0.3, clearcoat: 1 });
const HEAD = [3.12, 6.05] as const;

export interface Playing extends RunMoment {
  readonly run: AccessRun;
  /** Simulated nanoseconds since the first request left. */
  ns: number;
}

/**
 * Plays one batch at a fixed speed of simulated time. Nothing here is staged: who waits, how long
 * and for what comes from the run the engine has worked out.
 */
export function usePlayback(run: AccessRun | null, nonce: number) {
  const playing = useRef<Playing | null>(null);
  const [tenth, setTenth] = useState(10);
  const last = useRef(nonce);
  useEffect(() => {
    if (last.current === nonce) return;
    last.current = nonce;
    if (!run || stageBridge.motionReduced()) return;
    playing.current = { run, ns: 0, done: 0, progress: 0 };
    setTenth(0);
    sfx('signal');
  }, [nonce, run]);
  // a new hit rate empties the shaft
  useEffect(() => {
    if (!run) {
      playing.current = null;
      setTenth(10);
    }
  }, [run]);
  useFrame((_, dt) => {
    const p = playing.current;
    if (!p) return;
    p.ns += Math.min(dt, 0.05) * NS_PER_SECOND;
    momentAt(p.run, p.ns, p);
    const t = Math.floor((p.done / RUN_LENGTH) * 10);
    if (t !== tenth) setTenth(t);
    if (p.ns >= p.run.totalNs) {
      playing.current = null;
      sfx(p.run.averageNs <= D06_CACHE.budgetNs + 1e-9 ? 'success' : 'relay');
    }
  });
  return { playing, tenth };
}

/** Beads on a to-and-fro rail: each is one request, and none can start before the one ahead is back. */
export function Queue({ playing, waiting }: { playing: RefObject<Playing | null>; waiting: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const t = useMemo(() => ({ m: new THREE.Matrix4(), zero: new THREE.Matrix4().makeScale(0, 0, 0), at: [0, 0] as [number, number] }), []);
  const shift = useRef(waiting ? 0 : RUN_LENGTH);
  const drawn = useRef(false);
  useFrame((_, dt) => {
    const p = playing.current;
    const goal = p ? p.done + 1 : waiting ? 0 : RUN_LENGTH;
    if (shift.current === goal && drawn.current) return;
    drawn.current = true;
    // refilling the rail is quick, moving up follows the requests
    const next = stageBridge.motionReduced() ? goal : THREE.MathUtils.damp(shift.current, goal, p ? 22 : 7, dt);
    const s = (shift.current = Math.abs(next - goal) < 0.002 ? goal : next);
    for (let i = 0; i < RUN_LENGTH; i += 1) {
      const at = i - s;
      if (at < -0.6) ref.current!.setMatrixAt(i, t.zero);
      else {
        const [x, y] = queuePoint(Math.max(0, at), t.at);
        ref.current!.setMatrixAt(i, t.m.makeTranslation(x, y, 0));
      }
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[bead, beadMaterial, RUN_LENGTH]} frustumCulled={false} castShadow />;
}

export function QueueRack({ children }: { children: ReactNode }) {
  return (
    <group position={[SIDE_X, 0, BEAM.z]}>
      <Block mat="walnut" size={[4.06, 4.9, 0.16]} position={[0, HEAD[1] - 2.06, -0.24]} bevel={0.05} />
      <Block mat="felt" tint="#1d3a33" size={[3.86, 4.7, 0.06]} position={[0, HEAD[1] - 2.06, -0.15]} bevel={0.02} cast={false} />
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} material={material('brass')} position={[0, HEAD[1] - 0.17 - i * 0.46, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 3.75, 10]} />
        </mesh>
      ))}
      <group position={[HEAD[0] - SIDE_X, HEAD[1], 0]}>{children}</group>
    </group>
  );
}

const lampOff = material('plastic', '#241d18');
const lampHit = new THREE.MeshBasicMaterial({ color: new THREE.Color('#58e08d').multiplyScalar(1.3), toneMapped: false });

/** The lift shaft from the CPU down past every floor, with a lamp at each door. */
export function Shaft({ playing, order, visit }: { playing: RefObject<Playing | null>; order: readonly StorageId[]; visit: number | null }) {
  const car = useRef<THREE.Group>(null);
  const lamps = useRef(new Map<StorageId, THREE.Mesh>());
  const flash = useRef({ cache: 0, ram: 0 });
  const tour = useSpring(visit === null ? SHAFT.top + 0.25 : floorY(visit), 130, 19);
  const cacheY = floorY(order.indexOf('cache'));
  const ramY = floorY(order.indexOf('ram'));
  useFrame((_, dt) => {
    const p = playing.current;
    const f = flash.current;
    f.cache = Math.max(0, f.cache - dt * 5);
    f.ram = Math.max(0, f.ram - dt * 5);
    let y = tour.current;
    if (p) {
      const { done, progress } = p;
      const hit = p.run.accesses[Math.min(done, RUN_LENGTH - 1)].hit;
      y = THREE.MathUtils.lerp(SHAFT.top + 0.25, hit ? cacheY : ramY, tripDepth(progress));
      if (hit) f.cache = 1;
      else if (progress > 0.3) f.ram = 1;
    }
    car.current!.position.y = y;
    for (const [id, m] of lamps.current) m.material = (id === 'cache' && f.cache > 0) ? lampHit : id === 'ram' && f.ram > 0 ? LIT.red : visit !== null && order[visit] === id ? LIT.amber : lampOff;
  });
  const h = SHAFT.top + 0.6 - FLOOR.base;
  return (
    <group position={[SHAFT.x, 0, BUILDING_Z + 0.7]}>
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Block key={`${sx}${sz}`} mat="brass" size={[0.07, h, 0.07]} position={[sx * 0.42, FLOOR.base + h / 2, sz * 0.42]} bevel={0.02} />))}
      <Block mat="ceramic" tint="#4d4a44" size={[0.86, h, 0.04]} position={[0, FLOOR.base + h / 2, -0.44]} cast={false} />
      <mesh material={material('steel')} position={[0, FLOOR.base + h / 2, 0]}>
        <cylinderGeometry args={[0.018, 0.018, h, 8]} />
      </mesh>
      {order.map((id, i) => (
        <group key={i} position={[0, floorY(i), 0]}>
          <Block mat="brass" size={[0.9, 0.05, 0.9]} position={[0, -FLOOR.height / 2, 0]} bevel={0.01} />
          <mesh ref={(m) => void (m ? lamps.current.set(id, m) : lamps.current.delete(id))} material={lampOff} position={[0.42, 0.36, 0.5]}>
            <sphereGeometry args={[0.1, 18, 14]} />
          </mesh>
        </group>
      ))}
      <group ref={car} position={[0, SHAFT.top, 0]}>
        <Block mat="steel" size={[0.6, 0.06, 0.6]} position={[0, -0.26, 0]} bevel={0.02} />
        <Block mat="steel" size={[0.6, 0.06, 0.6]} position={[0, 0.26, 0]} bevel={0.02} />
        <mesh geometry={bead} material={LIT.amber} scale={1.15} />
      </group>
      <group position={[0, SHAFT.top + 0.5, 0.05]}>
        <Block mat="blackSteel" size={[1.7, 0.74, 1.1]} bevel={0.06} />
        <Block mat="brass" size={[1.76, 0.06, 1.16]} position={[0, -0.34, 0]} bevel={0.02} />
        <Engraving glow text="CPU" height={0.6} weight={700} color="#ffc65a" position={[0, 0.02, 0.56]} />
      </group>
    </group>
  );
}
