import { CameraControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';
import type { IntroShot, ResolvedQuality } from '../contracts.ts';
import { placeCaptions } from './labels.ts';
import { Dust, Nebula } from './backdrop.tsx';
import { StudioEnvironment } from './env.tsx';
import { useFx, useFxFlags } from './fxStore.ts';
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
  if (kind === 'dive')
    return offset
      .multiplyScalar(1.55)
      .add(target)
      .add(new THREE.Vector3(0, 1.5, 0));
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
        c.smoothTime = 0.17;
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
    const firstMount = firstRun.current;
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
        if (aborted()) return;
        c.smoothTime = 0.6;
        await c.setLookAt(...camera.position, ...camera.target, true);
        if (!cancelled) done.current?.();
      } else if (arrival && !reduced) {
        const from = arrivalStart(arrival, camera);
        await c.setLookAt(from.x, from.y, from.z, ...camera.target, false);
        c.smoothTime = arrival === 'pop' ? 0.11 : 0.19;
        await c.setLookAt(...camera.position, ...camera.target, true);
        c.smoothTime = 0.35;
        if (introActive && !cancelled) done.current?.();
      } else {
        c.smoothTime = 0.25;
        await c.setLookAt(...camera.position, ...camera.target, !firstMount && !introActive && !reduced);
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
  useFrame(({ size }) => {
    placeCaptions(size.width, size.height);
    frames.current += 1;
    if (frames.current === 2) stageBridge.ready(navId);
  });
  return null;
}

function Renderer({ high, liveShadows, id }: { high: boolean; liveShadows: boolean; id: number }) {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
    gl.shadowMap.enabled = high;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl, high]);
  // frozen shadows: render the map a few more frames (scene settling), then stop updating it
  useEffect(() => {
    gl.shadowMap.autoUpdate = liveShadows;
    if (!high || liveShadows) return;
    let n = 0;
    let raf = 0;
    const tick = () => {
      gl.shadowMap.needsUpdate = true;
      if ((n += 1) < 30) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gl, high, liveShadows, id]);
  return null;
}

/**
 * After the first frames, flags scenes heavy enough (tens of thousands of instances) that
 * shadows and floor reflections would double their cost.
 */
function SceneWeight() {
  const { gl } = useThree();
  const frames = useRef(0);
  const inspect = new URLSearchParams(window.location.search).has('measure');
  const setHeavy = useFx((s) => s.setHeavy);
  useEffect(() => {
    setHeavy(false);
  }, [setHeavy]);
  useFrame(() => {
    frames.current += 1;
    if (inspect && frames.current % 10 === 0) {
      gl.domElement.dataset.resources = JSON.stringify({ ...gl.info.memory, programs: gl.info.programs?.length });
    }
    if (frames.current === 4) setHeavy(gl.info.render.triangles > 250_000);
  });
  return null;
}

/** Double-click an object to fly in on it; double-click empty space to return to the page view. */
function useDoubleClickFocus(camera: { position: Vec3; target: Vec3 }) {
  return {
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useStageCamera.getState().focusPoint([e.point.x, e.point.y, e.point.z]);
    },
    onPointerMissed: (e: MouseEvent) => {
      if (e.type === 'dblclick') useStageCamera.getState().focus(camera.position, camera.target);
    },
  };
}

function pixelBudget() {
  return Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt((3840 * 2160) / (innerWidth * innerHeight))));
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
  /** Showcase pages (home, world map): shallow focus blur on the high tier. */
  readonly cinematic?: boolean;
}

/**
 * The single 3D surface every page uses. Dark wafer backdrop, fog, starfield, ACES tone
 * mapping, damped orbit camera with scripted intro shots, and bloom on the high tier.
 */
export function Surface({
  id,
  navId,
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
  cinematic = false,
}: StageProps & { id: number; navId: number }) {
  const high = quality === 'high';

  const setTier = useFx((s) => s.setTier);
  useLayoutEffect(() => setTier(high, fx === 'lite'), [setTier, high, fx]);
  const level = useFx((s) => s.level);
  const flags = useFxFlags();
  // Limit the backing buffer to one UHD screen even on a 4K logical desktop at 2×.
  const [maxDpr, setMaxDpr] = useState(pixelBudget);
  useEffect(() => {
    const resize = () => setMaxDpr(pixelBudget());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const dpr = high ? (flags.fullDpr ? maxDpr : Math.min(maxDpr, 1.25)) : Math.min(maxDpr, 1.25);
  const focus = useDoubleClickFocus(camera);
  const blur = high && flags.focusBlur && (cinematic || introActive);
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  // Keep the camera instance and the postprocessing passes across routes.
  const [lens] = useState(() => ({ position: [...camera.position] as [number, number, number], fov: 42, near: 0.1, far: 400 }));
  const reset = useRef(focus.onPointerMissed);
  reset.current = focus.onPointerMissed;
  return (
    <div
      className={['stage', className ?? ''].filter(Boolean).join(' ')}
      data-testid={testId}
      data-dpr={dpr.toFixed(2)}
      data-fx={fx}
      data-fx-level={high ? level : 'low'}
      role="img"
      aria-label={ariaLabel}
    >
      <Canvas
        frameloop={hidden ? 'never' : 'always'}
        key={quality}
        dpr={dpr}
        shadows={high}
        // the e2e pixel checks read the canvas back on the low tier; high skips the per-frame copy
        gl={{ antialias: !high, powerPreference: 'high-performance', preserveDrawingBuffer: !high }}
        camera={lens}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color('#070816');
          scene.fog = new THREE.Fog('#070816', fog[0], fog[1]);
        }}
        onPointerMissed={(e) => reset.current(e)}
      >
        <Renderer id={id} high={high} liveShadows={flags.liveShadows} />
        <StudioEnvironment intensity={high ? 0.6 : 0.45} />
        {high ? (
          <PerformanceMonitor
            // 60 Hz screens never exceed 75 fps: their "headroom" bound sits just under the refresh rate
            bounds={(hz) => (hz > 90 ? [50, 90] : [44, Math.max(50, hz - 4)])}
            flipflops={4}
            onDecline={() => useFx.getState().decline()}
            onIncline={() => useFx.getState().incline()}
          />
        ) : null}

        <fog attach="fog" args={['#070816', fog[0], fog[1]]} />
        <ambientLight intensity={0.16} />
        <hemisphereLight args={['#c1d3ea', '#05060c', 0.35]} />
        <directionalLight
          position={[9, 16, 7]}
          intensity={1.25}
          color="#f3f7ff"
          castShadow={flags.shadows}
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.03}
          shadow-camera-left={-24}
          shadow-camera-right={24}
          shadow-camera-top={24}
          shadow-camera-bottom={-24}
          shadow-camera-near={1}
          shadow-camera-far={70}
        />
        <pointLight position={[-10, 6, -8]} intensity={40} distance={60} color="#ffbd80" />
        {stars ? (
          <>
            {/* low tier: kept within ~10/255 of the wafer colour so the e2e "lit pixels" check still means "the scene drew" */}
            <Nebula gain={high ? 0.23 : 0.04} />
            <Dust count={high ? 140 : 48} />
          </>
        ) : null}
        <group key={id} onDoubleClick={focus.onDoubleClick}>
          <SceneWeight />
          <Suspense fallback={null}>
            {children}
            <FirstFrame navId={navId} />
          </Suspense>
          <CameraRig camera={camera} intro={intro} introActive={introActive} onIntroDone={onIntroDone} navId={navId} />
        </group>
        {high && glow > 0 ? (
          <EffectComposer multisampling={2}>
            <Bloom mipmapBlur luminanceThreshold={0.54} luminanceSmoothing={0.25} intensity={0.55 * glow} radius={0.75} />
            {blur ? <TiltShift2 blur={0.045} taper={0.7} start={[0.5, 0.0]} end={[0.5, 1.0]} samples={8} /> : null}
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            <Noise premultiply opacity={0.055} />
            <Vignette eskil={false} offset={0.22} darkness={0.58} />
          </EffectComposer>
        ) : null}
      </Canvas>
    </div>
  );
}
