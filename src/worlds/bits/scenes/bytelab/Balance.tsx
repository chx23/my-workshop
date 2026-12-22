import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Halo, PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay, PunchPlate } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { motionReduced } from '../stageKit.tsx';
import { D01_TARGETS, type D01Action, type D01State } from '../../levels/D01.runtime.ts';
import { CUBE, CUBES, beamAngle, bitOfCube, panCell, panSlot, sumText, trayCell } from './balanceMath.ts';
import { leverX } from './layout.ts';

const PIVOT: V3 = [0, 4.35, -2.2];
const ARM = 3.05;
const DROP = 2.75;
const TRAY_Z = 1.55;
const PILE_Y = 0.13;

const cubeGeometry = new RoundedBoxGeometry(CUBE * 0.93, CUBE * 0.93, CUBE * 0.93, 1, 0.018);
const cubeMaterial = new THREE.MeshStandardMaterial({ metalness: 0.72, roughness: 0.36, envMapIntensity: 1.1 });
const OFF = new THREE.Color('#7c7468');
const WARM = Array.from({ length: 8 }, (_, b) => new THREE.Color('#ffd27a').lerp(new THREE.Color('#d9772c'), b / 7));

/** The 255 cubes. A cube only moves when its switch (or a heavier one) does; it then arcs across. */
function Cubes({ pattern, angle }: { pattern: number; angle: { readonly current: number } }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const sim = useMemo(() => {
    const home = new Float32Array(CUBES * 3);
    for (let i = 0; i < CUBES; i += 1) {
      const [x, y, z] = trayCell(i);
      home.set([leverX(bitOfCube(i)) + x * CUBE, 0.1 + (y + 0.5) * CUBE, TRAY_Z + z * CUBE], i * 3);
    }
    return { home, from: home.slice(), pos: home.slice(), slot: new Int16Array(CUBES).fill(-1), t: new Float32Array(CUBES).fill(9), spin: new Float32Array(CUBES), started: false, resting: false };
  }, []);
  const tools = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), v: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), c: new THREE.Color() }), []);

  useLayoutEffect(() => {
    let order = 0;
    for (let i = 0; i < CUBES; i += 1) {
      const next = panSlot(i, pattern);
      if (next === sim.slot[i]) continue;
      const wasIn = sim.slot[i] >= 0;
      sim.slot[i] = next;
      sim.from.set(sim.pos.subarray(i * 3, i * 3 + 3), i * 3);
      const still = !sim.started || motionReduced();
      // shuffling inside the pan is quick, crossing over is staggered so the stream can be read
      const crossing = wasIn !== next >= 0;
      sim.t[i] = still ? 9 : crossing ? -Math.min(0.42, order * 0.006) : 0;
      sim.spin[i] = crossing ? ((i * 37) % 7) - 3 : 0;
      if (crossing) order += 1;
    }
    sim.started = true;
    sim.resting = false;
  }, [pattern, sim]);

  const lastAngle = useRef(99);
  useFrame((_, raw) => {
    const mesh = ref.current!;
    const a = angle.current;
    if (sim.resting && Math.abs(a - lastAngle.current) < 1e-5) return;
    lastAngle.current = a;
    const dt = Math.min(raw, 1 / 30);
    const px = PIVOT[0] - ARM * Math.cos(a);
    const py = PIVOT[1] - ARM * Math.sin(a) - DROP + PILE_Y;
    let moving = false;
    for (let i = 0; i < CUBES; i += 1) {
      const k = i * 3;
      const slot = sim.slot[i];
      let x = sim.home[k], y = sim.home[k + 1], z = sim.home[k + 2];
      if (slot >= 0) {
        const [cx, cy, cz] = panCell(slot);
        x = px + cx * CUBE;
        y = py + (cy + 0.5) * CUBE;
        z = PIVOT[2] + cz * CUBE;
      }
      const t = sim.t[i];
      let turn = 0;
      let u = 1;
      if (t < 1) {
        moving = true;
        sim.t[i] = Math.min(1, t + dt / (sim.spin[i] === 0 ? 0.26 : 0.56));
        const s = Math.max(0, sim.t[i]);
        u = s * s * (3 - 2 * s);
        const lift = sim.spin[i] === 0 ? 0.05 : 1.15;
        x = sim.from[k] + (x - sim.from[k]) * u;
        y = sim.from[k + 1] + (y - sim.from[k + 1]) * u + Math.sin(Math.PI * s) * lift;
        z = sim.from[k + 2] + (z - sim.from[k + 2]) * u;
        turn = (1 - u) * u * sim.spin[i] * 2.4;
      }
      sim.pos[k] = x;
      sim.pos[k + 1] = y;
      sim.pos[k + 2] = z;
      tools.q.setFromEuler(tools.e.set(turn, turn * 0.7, 0));
      mesh.setMatrixAt(i, tools.m.compose(tools.v.set(x, y, z), tools.q, tools.one));
      const lit = slot >= 0 ? u : 1 - u;
      mesh.setColorAt(i, tools.c.copy(OFF).lerp(WARM[bitOfCube(i)], sim.t[i] >= 1 ? (slot >= 0 ? 1 : 0) : lit));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    sim.resting = !moving;
  });
  return <instancedMesh ref={ref} args={[cubeGeometry, cubeMaterial, CUBES]} castShadow receiveShadow frustumCulled={false} />;
}

const weightRadius = (v: number) => 0.2 + 0.052 * Math.cbrt(v) * 1.55;

/** A turned brass weight. Its volume follows its value. */
function Weight({ value }: { value: number }) {
  const r = weightRadius(value);
  return (
    <group>
      <mesh material={material('brass')} position={[0, r * 0.75, 0]} castShadow>
        <cylinderGeometry args={[r * 0.96, r, r * 1.5, 48]} />
      </mesh>
      <mesh material={material('brass', '#a67f38')} position={[0, r * 1.56, 0]} castShadow>
        <cylinderGeometry args={[r * 0.34, r * 0.7, r * 0.18, 40]} />
      </mesh>
      <mesh material={material('brass')} position={[0, r * 1.86, 0]} castShadow>
        <sphereGeometry args={[r * 0.36, 28, 20]} />
      </mesh>
      <mesh material={material('ceramic', '#e9dfc8')} position={[0, r * 0.74, 0]} castShadow>
        <cylinderGeometry args={[r * 1.0, r * 1.02, r * 0.86, 48]} />
      </mesh>
      <Engraving text={String(value)} height={r * 0.95} weight={700} color="#241503" position={[0, r * 0.74, r * 1.03]} />
    </group>
  );
}

const STEP = (i: number): V3 => [-6.75, 0.24 + i * 0.5, 1.5 - i * 1.32];

function StepRack({ state, dispatch, live }: { state: D01State; dispatch: (a: D01Action) => void; live: boolean }) {
  return (
    <group>
      {D01_TARGETS.map((t, i) => (
        <RackStep key={t} index={i} value={t} current={state.target === i} answer={state.answers[i]} live={live} onPick={() => dispatch({ type: 'selectTarget', index: i })} />
      ))}
    </group>
  );
}

function RackStep({ index, value, current, answer, live, onPick }: { index: number; value: number; current: boolean; answer: number | null; live: boolean; onPick: () => void }) {
  const [x, y, z] = STEP(index);
  const { hot, handlers } = useHot(live && !current);
  const plate = useRef<THREE.Group>(null);
  const kept = useRef(answer ?? 0);
  if (answer !== null) kept.current = answer;
  const k = useSpring(answer !== null ? 1 : 0, 60, 13);
  useFrame(() => {
    const u = k.current;
    const g = plate.current!;
    g.visible = u > 0.01;
    // from the button on the bench to its place on the step
    g.position.set((1 - u) * 12.4 + 0.42, 0.06 + Math.sin(Math.PI * THREE.MathUtils.clamp(u, 0, 1)) * 2.2, 0.56 + (1 - u) * (1.35 - z));
    g.rotation.set(-0.95, 0, (1 - u) * 2.2);
  });
  return (
    <group position={[x, 0, z]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="walnut" size={[2.1, y, 1.3]} position={[0, y / 2, 0]} bevel={0.04} />
      <Block mat="brass" size={[2.12, 0.035, 0.06]} position={[0, y - 0.02, 0.63]} cast={false} />
      <mesh material={material('felt')} position={[-0.42, y + 0.006, -0.05]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[0.52, 40]} />
      </mesh>
      <group position={[-0.42, y, -0.05]}>
        <Halo on={hot} radius={0.5} y={0.02} />
      </group>
      <group ref={plate}>
        <group position={[0, y, 0]}>
          <PunchPlate pattern={kept.current} width={1.24} />
        </group>
      </group>
    </group>
  );
}

/** The four weights: the current one hangs in the right pan, the others wait on their steps. */
function Weights({ target, angle }: { target: number; angle: { readonly current: number } }) {
  return (
    <>
      {D01_TARGETS.map((t, i) => (
        <MovingWeight key={t} index={i} value={t} loaded={i === target} angle={angle} />
      ))}
    </>
  );
}

function MovingWeight({ index, value, loaded, angle }: { index: number; value: number; loaded: boolean; angle: { readonly current: number } }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(loaded ? 1 : 0, 34, 10.5);
  const [x, y, z] = STEP(index);
  useFrame(() => {
    const a = angle.current;
    const u = THREE.MathUtils.clamp(k.current, 0, 1);
    const px = PIVOT[0] + ARM * Math.cos(a);
    const py = PIVOT[1] + ARM * Math.sin(a) - DROP + PILE_Y;
    ref.current!.position.set(x - 0.42 + (px - x + 0.42) * u, y + (py - y) * u + Math.sin(Math.PI * u) * 2.6, z - 0.05 + (PIVOT[2] - z + 0.05) * u);
  });
  return (
    <group ref={ref}>
      <Weight value={value} />
    </group>
  );
}

function Pan({ side, angle }: { side: -1 | 1; angle: { readonly current: number } }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const a = angle.current;
    ref.current!.position.set(PIVOT[0] + side * ARM * Math.cos(a), PIVOT[1] + side * ARM * Math.sin(a), PIVOT[2]);
  });
  const r = 1.22;
  return (
    <group ref={ref}>
      <mesh material={material('brass')} castShadow>
        <sphereGeometry args={[0.09, 20, 14]} />
      </mesh>
      {[0, 1, 2].map((i) => {
        const ang = (i / 3) * Math.PI * 2 + Math.PI / 6 + Math.PI;
        const x = Math.sin(ang) * r;
        const z = Math.cos(ang) * r;
        const len = Math.hypot(r, DROP - 0.12);
        return (
          <mesh key={i} material={material('steel')} position={[x / 2, -(DROP - 0.12) / 2, z / 2]} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-x, DROP - 0.12, -z).normalize())} castShadow>
            <cylinderGeometry args={[0.013, 0.013, len, 6]} />
          </mesh>
        );
      })}
      <mesh material={material('brass')} position={[0, -DROP + 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r * 0.9, 0.09, 64]} />
      </mesh>
      <mesh material={material('brass', '#d8b061')} position={[0, -DROP + 0.1, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[r, 0.035, 10, 72]} />
      </mesh>
    </group>
  );
}

export function Balance({ state, dispatch, live, focus, settled }: { state: D01State; dispatch: (a: D01Action) => void; live: boolean; focus: boolean; settled: boolean }) {
  const target = D01_TARGETS[state.target];
  const diff = state.pattern - target;
  const angle = useSpring(beamAngle(diff), 26, 3.4);
  const beam = useRef<THREE.Group>(null);
  const needle = useRef<THREE.Group>(null);
  useFrame(() => {
    beam.current!.rotation.z = angle.current;
    needle.current!.rotation.z = angle.current * 3.1;
  });
  const even = diff === 0;
  const wasEven = useRef(even);
  useEffect(() => {
    if (even && !wasEven.current && focus) sfx('arrive', { gain: 0.7 });
    wasEven.current = even;
  }, [even, focus]);
  const lines = useMemo(
    () => [
      { text: String(state.pattern), size: 0.7, color: even ? '#7fe0a2' : '#ffb347' },
      state.wrapped ? { text: '第九位没地方放，回到 0', size: 0.29, color: '#ff9d90' } : { text: sumText(state.pattern), size: 0.29, color: '#c99a5c' },
    ],
    [state.pattern, state.wrapped, even]
  );
  return (
    <group>
      {/* base and column */}
      <Block mat="walnut" size={[4.3, 0.3, 1.9]} position={[0, 0.15, -2.2]} bevel={0.08} />
      <Block mat="brass" size={[4.34, 0.05, 1.94]} position={[0, 0.31, -2.2]} bevel={0.02} />
      <mesh material={material('brass')} position={[0, 0.46, PIVOT[2]]} castShadow>
        <cylinderGeometry args={[0.36, 0.52, 0.26, 40]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 2.4, PIVOT[2]]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 3.9, 32]} />
      </mesh>
      {[0.95, 3.6].map((y) => (
        <mesh rotation={[Math.PI / 2, 0, 0]} key={y} material={material('brass', '#d8b061')} position={[0, y, PIVOT[2]]} castShadow>
          <torusGeometry args={[0.2, 0.05, 12, 36]} />
        </mesh>
      ))}
      {/* beam */}
      <group ref={beam} position={[...PIVOT]}>
        <mesh material={material('steel')} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.36, 32]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} material={material('brass')} position={[(s * ARM) / 2, 0.02, 0]} rotation={[0, 0, (s * Math.PI) / 2]} castShadow>
            <cylinderGeometry args={[0.055, 0.13, ARM, 20]} />
          </mesh>
        ))}
        <mesh material={material('brass')} position={[0, 0.34, 0]} castShadow>
          <coneGeometry args={[0.11, 0.5, 24]} />
        </mesh>
      </group>
      <group ref={needle} position={[0, PIVOT[1], PIVOT[2] + 0.24]}>
        <mesh material={material('steel')} position={[0, -1.15, 0]}>
          <boxGeometry args={[0.035, 2.3, 0.02]} />
        </mesh>
      </group>
      {/* the arc the needle reads */}
      <group position={[0, PIVOT[1], PIVOT[2] + 0.2]}>
        {Array.from({ length: 17 }, (_, i) => {
          const a = ((i - 8) / 8) * 0.46;
          return (
            <mesh key={i} position={[Math.sin(a) * 2.42, -Math.cos(a) * 2.42, 0]} rotation={[0, 0, a]}>
              <boxGeometry args={[i === 8 ? 0.045 : 0.02, i % 4 === 0 ? 0.2 : 0.11, 0.02]} />
              <meshBasicMaterial color={i === 8 ? (even ? '#7fe0a2' : '#f5c451') : '#b49a6b'} toneMapped={false} />
            </mesh>
          );
        })}
      </group>
      <Pan side={-1} angle={angle} />
      <Pan side={1} angle={angle} />
      <Cubes pattern={state.pattern} angle={angle} />
      <Weights target={state.target} angle={angle} />
      <GlassDisplay position={[0, 0.98, -1.16]} rotation={[-0.22, 0, 0]} width={3.1} height={1.08} lines={lines} />
      {/* trays */}
      {Array.from({ length: 8 }, (_, bit) => (
        <group key={bit} position={[leverX(bit), 0, TRAY_Z]}>
          <Block mat="blackSteel" size={[0.94, 0.1, 0.94]} position={[0, 0.05, 0]} bevel={0.03} />
          <TrayLamp on={((state.pattern >> bit) & 1) === 1} />
        </group>
      ))}
      <StepRack state={state} dispatch={dispatch} live={live} />
      <PushButton position={[5.72, 0.02, 1.35]} radius={0.46} color={even ? '#5fd38d' : '#f5c451'} lit={even && focus} disabled={!live} onPress={() => dispatch({ type: 'lock' })}>
        <group position={[0, 0.03, 0.92]} rotation={[-0.95, 0, 0]}>
          <Block mat="brass" size={[1.36, 0.38, 0.05]} bevel={0.02} />
          <Engraving text={settled ? '都记下了' : '记下这个数'} height={0.24} color="#2a1a06" position={[0, 0, 0.03]} />
        </group>
      </PushButton>
      <PushButton position={[5.6, 0.02, -0.8]} radius={0.36} color="#cbb27a" disabled={!live} onPress={() => dispatch({ type: 'addOne' })}>
        <group position={[0, 0.03, 0.76]} rotation={[-0.95, 0, 0]}>
          <Block mat="brass" size={[0.86, 0.4, 0.05]} bevel={0.02} />
          <Engraving text="加 1" height={0.3} color="#2a1a06" position={[0, 0, 0.03]} />
        </group>
      </PushButton>
    </group>
  );
}

/** A strip on the front edge of a tray that lights while its cubes are away on the pan. */
function TrayLamp({ on }: { on: boolean }) {
  return (
    <mesh position={[0, 0.055, 0.475]}>
      <planeGeometry args={[0.7, 0.045]} />
      <meshBasicMaterial color={on ? '#ffb347' : '#2b231b'} toneMapped={false} />
    </mesh>
  );
}
