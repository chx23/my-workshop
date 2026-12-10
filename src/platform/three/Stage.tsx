import { CameraControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';
import type { IntroShot, ResolvedQuality } from '../contracts.ts';
import { prefersReducedMotion } from './quality.ts';
import { Starfield } from './primitives.tsx';
import './stage.css';

type Vec3 = readonly [number, number, number];

interface StageCameraStore {
  controls: CameraControls | null;
  /** Smoothly moves the camera; used by scenes for click-to-drill-in. */
  focus(position: Vec3, target: Vec3, smooth?: boolean): void;
}

export const useStageCamera = create<StageCameraStore>((_set, get) => ({
  controls: null,
  focus(position, target, smooth = true) {
    const c = get().controls;
    if (!c) return;
    void c.setLookAt(position[0], position[1], position[2], target[0], target[1], target[2], smooth && !prefersReducedMotion());
  },
}));

function CameraRig({
  camera,
  intro,
  introActive,
  onIntroDone,
}: {
  camera: { position: Vec3; target: Vec3 };
  intro?: readonly IntroShot[];
  introActive: boolean;
  onIntroDone?: () => void;
}) {
  const ref = useRef<CameraControls>(null);
  const done = useRef(onIntroDone);
  done.current = onIntroDone;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    useStageCamera.setState({ controls: c });
    return () => useStageCamera.setState({ controls: null });
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let cancelled = false;
    const run = async () => {
      if (introActive && intro && intro.length > 0 && !prefersReducedMotion()) {
        const [first, ...rest] = intro;
        await c.setLookAt(...first.position, ...first.target, false);
        for (const shot of [first, ...rest]) {
          if (cancelled) return;
          c.smoothTime = Math.max(0.25, shot.durationMs / 4000);
          await c.setLookAt(...shot.position, ...shot.target, true);
          await new Promise((r) => setTimeout(r, Math.max(0, shot.durationMs * 0.35)));
        }
        if (cancelled) return;
        c.smoothTime = 0.6;
        await c.setLookAt(...camera.position, ...camera.target, true);
        if (!cancelled) done.current?.();
      } else {
        c.smoothTime = 0.25;
        await c.setLookAt(...camera.position, ...camera.target, !introActive);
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
      minDistance={2}
      maxDistance={80}
      maxPolarAngle={Math.PI * 0.49}
      smoothTime={0.35}
      draggingSmoothTime={0.12}
      enabled={!introActive}
    />
  );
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
}: StageProps) {
  const high = quality === 'high';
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
      role="img"
      aria-label={ariaLabel}
    >
      <Canvas
        dpr={dpr}
        gl={{ antialias: !high, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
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
        <CameraRig camera={camera} intro={intro} introActive={introActive} onIntroDone={onIntroDone} />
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
