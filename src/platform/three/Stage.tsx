import { CameraControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';
import type { IntroShot, ResolvedQuality } from '../contracts.ts';
import { Starfield } from './primitives.tsx';
import { stageBridge, type ArrivalKind } from './stageBridge.ts';
import './stage.css';

type Vec3 = readonly [number, number, number];

interface StageCameraStore {
  controls: CameraControls | null;
  /** Bumped to abort a running intro (a transition or a focus move takes over the camera). */
  introEpoch: number;
  /** Smoothly moves the camera; used by scenes for click-to-drill-in. */
  focus(position: Vec3, target: Vec3, smooth?: boolean): void;
  /** Keeps the current viewing direction, moves the orbit target to `point` and closes in. */
  focusPoint(point: Vec3, distance?: number): void;
}

export const useStageCamera = create<StageCameraStore>((set, get) => ({
  controls: null,
  introEpoch: 0,
  focus(position, target, smooth = true) {
    const c = get().controls;
    if (!c) return;
    set({ introEpoch: get().introEpoch + 1 });
    void c.setLookAt(position[0], position[1], position[2], target[0], target[1], target[2], smooth && !stageBridge.motionReduced());
  },
  focusPoint(point, distance) {
    const c = get().controls;
    if (!c) return;
    set({ introEpoch: get().introEpoch + 1 });
    const smooth = !stageBridge.motionReduced();
    c.smoothTime = 0.45;
    void c.moveTo(point[0], point[1], point[2], smooth);
    void c.dollyTo(distance ?? Math.max(4, c.distance * 0.55), smooth);
  },
}));

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

/** Pose the arrival move starts from, continuing the direction of the leave move. */
function arrivalStart(kind: ArrivalKind, camera: { position: Vec3; target: Vec3 }): THREE.Vector3 {
  const target = tmpB.set(...camera.target);
  const offset = tmpA.set(...camera.position).sub(target);
  if (kind === 'dive') return offset.multiplyScalar(1.55).add(target).add(new THREE.Vector3(0, 1.5, 0));
  if (kind === 'back') return offset.multiplyScalar(0.55).add(target);
  if (kind === 'slide') {
    const side = new THREE.Vector3().crossVectors(offset, new THREE.Vector3(0, 1, 0)).normalize();
    return offset.add(target).addScaledVector(side, offset.length() * 0.45);
  }
  return offset.multiplyScalar(1.15).add(target);
}

function CameraRig({
  camera,
  intro,
  introActive,
  onIntroDone,
  navId,
}: {
  camera: { position: Vec3; target: Vec3 };
  intro?: readonly IntroShot[];
  introActive: boolean;
  onIntroDone?: () => void;
  navId: number;
}) {
  const ref = useRef<CameraControls>(null);
  const done = useRef(onIntroDone);
  done.current = onIntroDone;
  const firstRun = useRef(true);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    useStageCamera.setState({ controls: c });
    // r3f unmounts asynchronously: only clear the store if it still points at this rig
    return () => {
      if (useStageCamera.getState().controls === c) useStageCamera.setState({ controls: null });
    };
  }, []);

  /* leave beat: the current stage dives / slides / pulls back while the veil closes */
  useEffect(
    () =>
      stageBridge.onLeave((kind, at) => {
        const c = ref.current;
        if (!c || stageBridge.motionReduced()) return;
        useStageCamera.setState({ introEpoch: useStageCamera.getState().introEpoch + 1 });
        c.enabled = false;
        c.smoothTime = 0.3;
        if (kind === 'dive') {
          if (at) void c.moveTo(at[0], at[1], at[2], true);
          void c.dollyTo(Math.max(1.5, c.distance * (at ? 0.25 : 0.4)), true);
        } else if (kind === 'back') {
          void c.dollyTo(c.distance * 1.9, true);
          void c.rotate(0, -0.18, true);
        } else {
          void c.truck(c.distance * 0.7, 0, true);
        }
      }),
    []
  );

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let cancelled = false;
    const epoch = useStageCamera.getState().introEpoch;
    const aborted = () => cancelled || useStageCamera.getState().introEpoch !== epoch;
    const reduced = stageBridge.motionReduced();
    const arrival = firstRun.current ? stageBridge.consumeArrival(navId) : null;
    firstRun.current = false;
    const run = async () => {
      if (introActive && intro && intro.length > 0 && !reduced) {
        const [first, ...rest] = intro;
        await c.setLookAt(...first.position, ...first.target, false);
        for (const shot of [first, ...rest]) {
          if (aborted()) break;
          c.smoothTime = Math.max(0.25, shot.durationMs / 4000);
          await c.setLookAt(...shot.position, ...shot.target, true);
          await new Promise((r) => setTimeout(r, Math.max(0, shot.durationMs * 0.35)));
        }
        if (cancelled) return;
        c.smoothTime = 0.6;
        await c.setLookAt(...camera.position, ...camera.target, true);
        if (!cancelled) done.current?.();
      } else if (arrival && !reduced) {
        const from = arrivalStart(arrival, camera);
        await c.setLookAt(from.x, from.y, from.z, ...camera.target, false);
        c.smoothTime = arrival === 'pop' ? 0.45 : 0.7;
        await c.setLookAt(...camera.position, ...camera.target, true);
        c.smoothTime = 0.35;
        if (introActive && !cancelled) done.current?.();
      } else {
        c.smoothTime = 0.25;
        await c.setLookAt(...camera.position, ...camera.target, !introActive && !reduced);
        if (introActive && !cancelled) done.current?.();
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // camera tuple identity changes per render; key on its values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introActive, intro, camera.position.join(','), camera.target.join(',')]);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={1.5}
      maxDistance={80}
      maxPolarAngle={Math.PI * 0.49}
      smoothTime={0.35}
      draggingSmoothTime={0.12}
      enabled={!introActive}
    />
  );
}

/** Reports the first rendered frames to the transition director (the veil opens on it). */
function FirstFrame({ navId }: { navId: number }) {
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === 3) stageBridge.ready(navId);
  });
  return null;
}

function FrameOnResize() {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
  }, [gl]);
  return null;
}

export interface StageProps {
  readonly quality: ResolvedQuality;
  readonly camera: { readonly position: Vec3; readonly target: Vec3 };
  readonly intro?: readonly IntroShot[];
  readonly introActive?: boolean;
  readonly onIntroDone?: () => void;
  readonly children: ReactNode;
  /** Bloom strength multiplier; 0 disables bloom. */
  readonly glow?: number;
  readonly stars?: boolean;
  readonly fog?: readonly [number, number];
  readonly className?: string;
  readonly testId?: string;
  readonly ariaLabel: string;
  /** `lite` for workspace layouts (large 2D dock over the stage): skips the costliest effects. */
  readonly fx?: 'full' | 'lite';
}

/**
 * The single 3D surface every page uses. Dark wafer backdrop, fog, starfield, ACES tone
 * mapping, damped orbit camera with scripted intro shots, and bloom on the high tier.
 */
export function Stage({
  quality,
  camera,
  intro,
  introActive = false,
  onIntroDone,
  children,
  glow = 1,
  stars = true,
  fog = [28, 90],
  className,
  testId,
  ariaLabel,
  fx = 'full',
}: StageProps) {
  const high = quality === 'high';
  const [navId] = useState(() => stageBridge.currentNavId());
  /*
   * Adaptive resolution on the high tier: while the average frame rate (2.5 s windows) stays
   * under 50 fps the pixel ratio steps down towards 1, and climbs back above 75 fps. At the
   * bottom of the range MSAA is dropped too.
   */
  const [perfFactor, setPerfFactor] = useState(1);
  const maxDpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const dpr = high ? 1 + (maxDpr - 1) * perfFactor : Math.min(maxDpr, 1.25);
  const msaa = high && perfFactor > 0 ? 4 : 0;
  return (
    <div
      className={['stage', className ?? ''].filter(Boolean).join(' ')}
      data-testid={testId}
      data-dpr={dpr.toFixed(2)}
      data-fx={fx}
      role="img"
      aria-label={ariaLabel}
    >
      <Canvas
        key={quality}
        dpr={dpr}
        // the e2e pixel checks read the canvas back on the low tier; high skips the per-frame copy
        gl={{ antialias: !high, powerPreference: 'high-performance', preserveDrawingBuffer: !high }}
        camera={{ position: [...camera.position], fov: 42, near: 0.1, far: 400 }}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color('#070816');
          scene.fog = new THREE.Fog('#070816', fog[0], fog[1]);
        }}
      >
        <FrameOnResize />
        {high ? (
          <PerformanceMonitor
            factor={1}
            bounds={() => [50, 75]}
            onChange={({ factor }) => setPerfFactor(factor)}
          />
        ) : null}
        <ambientLight intensity={0.35} />
        <directionalLight position={[8, 14, 6]} intensity={0.9} color="#cfd6ff" />
        <pointLight position={[-10, 6, -8]} intensity={40} distance={60} color="#a285ff" />
        {stars ? <Starfield count={high ? 1600 : 500} /> : null}
        <Suspense fallback={null}>{children}</Suspense>
        <CameraRig camera={camera} intro={intro} introActive={introActive} onIntroDone={onIntroDone} navId={navId} />
        <FirstFrame navId={navId} />
        {high && glow > 0 ? (
          <EffectComposer multisampling={msaa}>
            <Bloom mipmapBlur luminanceThreshold={0.22} luminanceSmoothing={0.2} intensity={0.85 * glow} />
            <Noise premultiply opacity={0.18} />
            <Vignette eskil={false} offset={0.22} darkness={0.72} />
          </EffectComposer>
        ) : null}
      </Canvas>
    </div>
  );
}
