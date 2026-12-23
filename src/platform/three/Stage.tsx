import { CameraControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode, type BloomEffect, type EffectComposer as EffectComposerImpl } from 'postprocessing';
import { Suspense, startTransition, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';
import type { IntroShot, ResolvedQuality } from '../contracts.ts';
import { placeCaptions } from './labels.ts';
import { Dust, Nebula } from './backdrop.tsx';
import { StudioEnvironment } from './env.tsx';
import { useFx, useFxFlags } from './fxStore.ts';
import { stageBridge } from './stageBridge.ts';
import { waferSet } from './sets/wafer.ts';
import type { StageSet } from './sets/types.ts';
import { Carry } from './Carry.tsx';
import { curtain } from './curtain.ts';
import { Flight } from './Flight.tsx';
import { drawingsOf, isDrawable, link } from './programs.ts';
import { warmUp, type Warmup } from './warm.ts';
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
    c.smoothTime = 0.18;
    void c.moveTo(point[0], point[1], point[2], smooth);
    void c.dollyTo(distance ?? Math.max(4, c.distance * 0.55), smooth);
  },
}));

type Lens = { position: Vec3; target: Vec3 };

function poseOf(c: CameraControls): Lens {
  return {
    position: c.getPosition(new THREE.Vector3(), false).toArray(),
    target: c.getTarget(new THREE.Vector3(), false).toArray(),
  };
}

function CameraRig({
  camera, intro, introActive, onIntroDone, navId, glide, from,
}: Pick<StageProps, 'camera' | 'intro' | 'introActive' | 'onIntroDone' | 'glide' | 'from'> & { navId: number }) {
  const ref = useRef<CameraControls>(null);
  const done = useRef(onIntroDone);
  done.current = onIntroDone;
  const previous = useRef(-1);
  const active = useRef('');
  const saved = useRef(new Map<string, Lens>());
  const departure = useRef<Lens | null>(null);
  const started = useRef(0);
  const moved = useRef(false);
  const [[eye, target, goal, point]] = useState(() => Array.from({ length: 4 }, () => new THREE.Vector3()));

  useLayoutEffect(() => {
    const c = ref.current!;
    useStageCamera.setState({ controls: c });
    // A slow frame may cost time, never distance: the camera must not leap to where it would have been.
    const update = c.update.bind(c);
    c.update = (dt: number) => update(Math.min(dt, 1 / 30));
    const take = () => {
      if (stageBridge.transfer().phase !== 'idle') {
        const lens = poseOf(c);
        void c.setLookAt(...lens.position, ...lens.target, false);
        departure.current = null;
        stageBridge.interrupt();
      }
      moved.current = true;
    };
    c.addEventListener('control', take);
    const rest = () => { c.smoothTime = .17; };
    c.addEventListener('rest', rest);
    const unsubscribe = stageBridge.onLeave((kind, at) => {
      useStageCamera.setState({ introEpoch: useStageCamera.getState().introEpoch + 1 });
      const pose = departure.current ?? poseOf(c);
      departure.current = pose;
      if (moved.current && active.current) saved.current.set(active.current, pose);
      c.smoothTime = 0.14;
      const direction = new THREE.Vector3(...pose.position).sub(new THREE.Vector3(...pose.target));
      const dest = new THREE.Vector3(...pose.target);
      if (kind === 'dive') {
        if (at) dest.lerp(new THREE.Vector3(...at), .86);
        direction.multiplyScalar(at ? .53 : .76);
      } else if (kind === 'back') {
        direction.multiplyScalar(1.28);
      } else {
        const side = new THREE.Vector3().crossVectors(direction, c.camera.up);
        dest.addScaledVector(side, -.32);
      }
      direction.add(dest);
      void c.setLookAt(...direction.toArray(), ...dest.toArray(), true);
    });
    return () => {
      c.removeEventListener('control', take);
      c.removeEventListener('rest', rest);
      unsubscribe();
      if (useStageCamera.getState().controls === c) useStageCamera.setState({ controls: null });
    };
  }, []);

  useLayoutEffect(() => {
    let cancelled = false;
    let hold = 0;
    const begin = () => {
      const c = ref.current!;
      const initial = previous.current < 0;
      const route = window.location.hash;
      const key = route.startsWith('#/w/') || route.startsWith('#/play/') ? route : '';
      const changed = previous.current !== navId || key !== active.current;
      if (changed) {
        if (moved.current && active.current && !departure.current) saved.current.set(active.current, poseOf(c));
        active.current = key;
        departure.current = null;
        moved.current = false;
        previous.current = navId;
        started.current = performance.now();
        c.enabled = !introActive;
      }
      const arrival = changed ? stageBridge.consumeArrival(navId) : null;
      const reduced = stageBridge.motionReduced();
      const snapshot = changed ? saved.current.get(active.current) : undefined;
      const end = snapshot ?? camera;
      if (introActive && !reduced && intro?.length) {
        const epoch = useStageCamera.getState().introEpoch;
        const play = async () => {
          for (const shot of intro) {
            if (cancelled || useStageCamera.getState().introEpoch !== epoch) return;
            c.smoothTime = Math.max(.18, shot.durationMs / 4000);
            await c.setLookAt(...shot.position, ...shot.target, true);
          }
          if (!cancelled && useStageCamera.getState().introEpoch === epoch) done.current?.();
        };
        void play();
      } else if (from && arrival && !snapshot && !reduced) {
        // Open on what was carried in, then draw back to the working view.
        void c.setLookAt(...from.position, ...from.target, false);
        c.update(0);
        hold = window.setTimeout(() => {
          if (cancelled || moved.current) return;
          c.smoothTime = 0.55;
          void c.setLookAt(...camera.position, ...camera.target, true);
        }, 950);
      } else {
        // The same damped orbit survives across worlds. A new destination only
        // changes the end state; velocity and current viewpoint are retained.
        c.smoothTime = changed && arrival ? (arrival === 'pop' ? .067 : .086) : changed && glide ? glide : .17;
        void c.setLookAt(...end.position, ...end.target, !initial && !reduced);
        c.normalizeRotations();
        if (initial || reduced) c.update(0);
        if (introActive) done.current?.();
      }
    };
    // Behind the cover nothing moves: the whole arrival is there to be seen.
    const forget = curtain.whenRisen(begin);
    return () => {
      cancelled = true;
      forget();
      window.clearTimeout(hold);
    };
  }, [navId, introActive, intro, camera.position.join(','), camera.target.join(',')]);

  useFrame(() => {
    const c = ref.current!;
    const transfer = stageBridge.transfer();
    if (transfer.phase === 'idle' && departure.current) {
      const savedPose = departure.current;
      departure.current = null;
      void c.setLookAt(...savedPose.position, ...savedPose.target, !stageBridge.motionReduced());
    }
    if (transfer.phase !== 'in' || transfer.navId !== navId || performance.now() - started.current < 232) return;
    c.getPosition(eye, false);
    c.getTarget(target, false);
    c.getPosition(goal, true);
    c.getTarget(point, true);
    const epsilon = Math.max(.02, goal.distanceTo(point) * .012);
    if (eye.distanceTo(goal) <= epsilon && target.distanceTo(point) <= epsilon) {
      stageBridge.settled(navId);
      c.smoothTime = .17;
    }
  });
  return <CameraControls ref={ref} makeDefault minDistance={1.5} maxDistance={80}
    maxPolarAngle={Math.PI * .49} smoothTime={.17} draggingSmoothTime={.072} enabled={!introActive} />;
}

/** Prepares a new place behind the cover, then lets it be seen and starts the final movement. */
function FirstFrame({ navId, high }: { navId: number; high: boolean }) {
  const frames = useRef(0);
  const here = useRef<THREE.Group>(null);
  const work = useRef<Warmup | null>(null);
  const { gl, scene, camera } = useThree();
  useLayoutEffect(() => {
    if (!curtain.covering()) return;
    const w = (work.current = warmUp(here.current!.parent!, gl, scene, camera, !high));
    return () => {
      if (work.current === w) w.end();
      work.current = null;
    };
  }, []);
  useFrame(() => {
    // Dev builds only: lets scripts/label-fit-probe.mjs measure labels against the meshes under them.
    if (import.meta.env.DEV && frames.current === 0) Object.assign(window, { __stage: { scene, camera, canvas: gl.domElement, Raycaster: THREE.Raycaster, Box3: THREE.Box3, Vector2: THREE.Vector2, Vector3: THREE.Vector3, Matrix4: THREE.Matrix4 } });
    if (work.current) {
      if (!work.current.step()) return;
      work.current = null;
      frames.current = 1;
    }
    frames.current += 1;
    if (frames.current === 2) {
      // Nothing covered the very first place, so it was drawn unprepared: hold on to its shaders now.
      if (!curtain.covering()) {
        const all: Parameters<typeof link>[1][number][] = [];
        scene.traverse((o) => void (isDrawable(o) && o.material && all.push(o)));
        void link(gl, all, !high, scene, camera);
      }
      curtain.rise();
      stageBridge.ready(navId);
    }
  }, -3);
  // after every label has moved; none is shown over the picture of another place
  useFrame(({ size }) => {
    if (!curtain.covering()) placeCaptions(size.width, size.height);
  });
  return <group ref={here} />;
}

/**
 * The place on stage. The next one is built in slices between frames while this one is still
 * mounted; props of the same place pass straight through, so nothing the hand does waits.
 */
function Place({ id, children }: { id: number; children: (id: number) => ReactNode }) {
  const [on, setOn] = useState(id);
  const old = useRef(children);
  // Only once it is really on stage: the slices being built are thrown away whenever the page changes meanwhile,
  // and the old place would then be handed the new one's objects, unprepared.
  useLayoutEffect(() => {
    if (on === id) old.current = children;
  });
  useLayoutEffect(() => {
    if (on === id) return;
    if (curtain.covering()) startTransition(() => setOn(id));
    else setOn(id);
  }, [on, id]);
  return on === id ? children(on) : old.current(on);
}

function Renderer({ high, liveShadows, id, exposure }: { high: boolean; liveShadows: boolean; id: number; exposure: number }) {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
    gl.shadowMap.enabled = high;
    gl.shadowMap.type = THREE.PCFShadowMap;
  }, [gl, high, exposure]);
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
    if (curtain.covering()) return;
    frames.current += 1;
    if (inspect && frames.current % 10 === 0) {
      gl.domElement.dataset.resources = JSON.stringify({ ...gl.info.memory, programs: gl.info.programs?.length });
    }
    if (frames.current === 4) setHeavy(gl.info.render.triangles > 250_000);
  });
  return null;
}

/** Bloom whose strength follows the room. As a prop it would rebuild the whole effect chain. */
function Glow({ intensity }: { intensity: number }) {
  const ref = useRef<BloomEffect>(null);
  useLayoutEffect(() => {
    ref.current!.intensity = intensity;
  }, [intensity]);
  return <Bloom ref={ref} mipmapBlur luminanceThreshold={0.54} luminanceSmoothing={0.25} radius={0.75} />;
}

let rehearsed = false;
/**
 * The focus blur and the contact shading belong to pages further in. Their shaders are linked here,
 * by a second effect chain that never draws, while the visitor is still looking at the first page.
 */
function Rehearsal() {
  const { gl } = useThree();
  const [on, setOn] = useState(false);
  const frames = useRef(0);
  const chain = useRef<EffectComposerImpl>(null);
  const Shading = useOcclusion(on);
  useFrame(() => {
    if (rehearsed) return;
    if (curtain.covering()) {
      frames.current = 0;
      if (on) setOn(false);
      return;
    }
    frames.current += 1;
    if (!on && frames.current === 100) {
      frames.current = 0;
      setOn(true);
    }
    // a few frames after its last part has arrived, one pass a frame
    if (!on || !Shading || !chain.current) return;
    const at = frames.current - 6;
    const { passes } = chain.current;
    if (at < 0) return;
    if (at < passes.length) void link(gl, drawingsOf(passes[at]), at === passes.length - 1);
    else {
      rehearsed = true;
      setOn(false);
    }
  });
  if (!on) return null;
  return (
    <EffectComposer ref={chain} enabled={false} multisampling={2}>
      {Shading ? <Shading radius={1} intensity={1} spare /> : <></>}
      <Glow intensity={0.5} />
      <FocusBlur />
      <Film />
    </EffectComposer>
  );
}
const FocusBlur = () => <TiltShift2 blur={0.045} taper={0.7} start={[0.5, 0.0]} end={[0.5, 1.0]} samples={8} />;
const Film = () => (
  <>
    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    <Noise premultiply opacity={0.055} />
    <Vignette eskil={false} offset={0.22} darkness={0.58} />
  </>
);

/** Double-click an object to fly in on it; double-click empty space to return to the page view. */
/** The contact shading pass, fetched the first time a room needs it and kept from then on. */
let occlusion: typeof import('./Occlusion.tsx').Occlusion | null = null;
function useOcclusion(wanted: boolean) {
  const [, arrived] = useState(false);
  useEffect(() => {
    if (!wanted || occlusion) return;
    let alive = true;
    import('./Occlusion.tsx').then(
      (m) => {
        occlusion = m.Occlusion;
        if (alive) arrived(true);
      },
      // The room is complete without it.
      () => undefined
    );
    return () => {
      alive = false;
    };
  }, [wanted]);
  return occlusion;
}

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
  /** Where the camera opens when this page is reached from another one, before it draws back to `camera`. */
  readonly from?: { readonly position: Vec3; readonly target: Vec3 };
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
  /** The physical room: light, reflections, backdrop. Default: the wafer stage. */
  readonly set?: StageSet;
  /** Seconds of smoothing when the page moves between two views of one continuous scene. */
  readonly glide?: number;
}

/** Frames the room for the part of the canvas below the top bar; the `crown` above it just shows more of the room. */
function Framing({ crown }: { crown: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera & { manual?: boolean };
  const { width, height } = useThree((s) => s.size);
  useLayoutEffect(() => {
    camera.manual = true;
    camera.setViewOffset(width, Math.max(1, height - crown), 0, -crown, width, height);
  }, [camera, width, height, crown]);
  return null;
}

/**
 * The key light and the lamp follow their room, and slide along when the same room is entered at
 * another place; the shadow camera is refitted without touching any shader.
 */
function Sun({ id, set, casts }: { id: number; set: StageSet; casts: boolean }) {
  const { sun, lamp } = set;
  const light = useRef<THREE.DirectionalLight>(null);
  const bulb = useRef<THREE.PointLight>(null);
  const shown = useRef(-1);
  const goal = useRef({ at: new THREE.Vector3(), look: new THREE.Vector3(), lamp: new THREE.Vector3(), moving: false });
  useLayoutEffect(() => {
    const l = light.current!;
    const cam = l.shadow.camera;
    cam.left = cam.bottom = -sun.span;
    cam.right = cam.top = sun.span;
    cam.updateProjectionMatrix();
    const g = goal.current;
    g.at.set(...sun.at);
    g.look.set(...(sun.look ?? ([0, 0, 0] as const)));
    g.lamp.set(...lamp.at);
    g.moving = shown.current === id && !stageBridge.motionReduced();
    shown.current = id;
    if (!g.moving) {
      l.position.copy(g.at);
      l.target.position.copy(g.look);
      l.target.updateMatrixWorld();
      bulb.current!.position.copy(g.lamp);
    }
    l.shadow.needsUpdate = true;
  }, [id, sun, lamp]);
  useFrame((_, dt) => {
    const g = goal.current;
    if (!g.moving) return;
    const l = light.current!;
    const k = 1 - Math.exp(-3.2 * Math.min(dt, 0.1));
    l.position.lerp(g.at, k);
    l.target.position.lerp(g.look, k);
    bulb.current!.position.lerp(g.lamp, k);
    if (l.position.distanceTo(g.at) < 0.01) {
      g.moving = false;
      l.position.copy(g.at);
      l.target.position.copy(g.look);
      bulb.current!.position.copy(g.lamp);
    }
    l.target.updateMatrixWorld();
  });
  return (
    <>
    <directionalLight
      ref={light}
      intensity={sun.intensity}
      color={sun.color}
      castShadow={casts}
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.03}
      shadow-camera-near={1}
      shadow-camera-far={70}
    />
    <pointLight ref={bulb} intensity={lamp.intensity} distance={lamp.distance} color={lamp.color} />
    </>
  );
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
  set = waferSet,
  stars = set.stars ?? false,
  fog = set.fog,
  glide,
  from,
  className,
  testId,
  ariaLabel,
  fx = 'full',
  cinematic = false,
  crown,
}: StageProps & { id: number; navId: number; crown: number }) {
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
  const Occlusion = useOcclusion(high && Boolean(set.occlusion));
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
          scene.background = new THREE.Color(set.background);
          scene.fog = new THREE.Fog(set.background, fog[0], fog[1]);
        }}
        onPointerMissed={(e) => reset.current(e)}
      >
        <Renderer id={id} high={high} liveShadows={flags.liveShadows} exposure={set.exposure ?? 1.05} />
        <StudioEnvironment env={set.env} scale={high ? 1 : 0.75} />
        {high ? (
          <PerformanceMonitor
            // 60 Hz screens never exceed 75 fps: their "headroom" bound sits just under the refresh rate
            bounds={(hz) => (hz > 90 ? [50, 90] : [44, Math.max(50, hz - 4)])}
            flipflops={4}
            onDecline={() => useFx.getState().decline()}
            onIncline={() => useFx.getState().incline()}
          />
        ) : null}

        <color attach="background" args={[set.background]} />
        <fog attach="fog" args={[set.background, fog[0], fog[1]]} />
        <ambientLight intensity={set.ambient} />
        <hemisphereLight args={[...set.sky]} />
        <Sun id={id} set={set} casts={flags.shadows} />
        {stars ? (
          <>
            {/* low tier: kept within ~10/255 of the wafer colour so the e2e "lit pixels" check still means "the scene drew" */}
            <Nebula gain={high ? 0.23 : 0.04} />
            <Dust count={high ? 140 : 48} />
          </>
        ) : null}
        <Place id={id}>
          {(shown) => (
            <group key={shown} onDoubleClick={focus.onDoubleClick}>
              <SceneWeight />
              <Suspense fallback={null}>
                {children}
                <FirstFrame navId={navId} high={high && glow > 0} />
              </Suspense>
            </group>
          )}
        </Place>
        <CameraRig camera={camera} intro={intro} introActive={introActive} onIntroDone={onIntroDone} navId={navId} glide={glide} from={from} />
        <Framing crown={crown} />
        <Flight navId={navId} />
        <Carry set={set} navId={navId} />
        {high && glow > 0 ? <Rehearsal /> : null}
        {high && glow > 0 ? (
          <EffectComposer multisampling={2}>
            {Occlusion && set.occlusion && flags.occlusion ? <Occlusion radius={set.occlusion.radius} intensity={set.occlusion.intensity} /> : <></>}
            <Glow intensity={0.55 * glow * (set.bloom ?? 1)} />
            {blur ? <FocusBlur /> : null}
            <Film />
          </EffectComposer>
        ) : null}
      </Canvas>
    </div>
  );
}
