import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block, GlassDisplay, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { heightOf } from '../engine/pcm.ts';
import { curveOf, FINE, KNOTS, pull, TOP, type Shape } from '../engine/wave.ts';
import { figureCards } from './figures.ts';
import { RIG, ROOM, RIG_AT } from './layout.ts';
import { stairs, useRibbon } from './ribbon.ts';

const { width: W, amp: A, tape: TAPE } = RIG;
const LEFT = -W / 2;
const RAIL = 2.06;
const REST = 1.74;
const MOST = 192;
const POINTS = 385;
export const CARDS = 36;
/** The comb stands still for a moment, crosses, and the last numbers get time to land. */
export const LEAD = 0.45;
export const TAIL = 1.0;
export const hitTime = (i: number, n: number, seconds: number) => LEAD + ((i + 0.5) / n) * (seconds - LEAD - TAIL);

/** Weights that turn 96 knots into a smooth line; the same curve the engine measures. */
const weights = (() => {
  const w = new Float32Array(POINTS * KNOTS);
  for (let p = 0; p < POINTS; p += 1) for (let k = 0; k < KNOTS; k += 1) {
    const d = p / (POINTS - 1) - k / KNOTS, s = Math.sin(Math.PI * d);
    w[p * KNOTS + k] = Math.abs(s) < 1e-9 ? 1 : Math.sin(Math.PI * KNOTS * d) / (KNOTS * Math.tan(Math.PI * d));
  }
  return w;
})();

/** Which numbers fit on the tape side by side, and how large they can be printed. */
export function figuresFor(n: number, bits: number): { readonly every: number; readonly height: number } {
  // the widest number, and a gap
  const chars = (bits > 7 ? 4 : bits > 4 ? 3 : 2) + 0.8;
  const every = Math.max(1, Math.ceil((0.13 * chars * n) / W));
  return { every, height: Math.min(0.4, (2.1 * every * W) / n / chars) };
}

const pin = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const ball = new THREE.SphereGeometry(1, 16, 12);
const slab = new THREE.BoxGeometry(1, 1, 1);

const bounce = (t: number) => 1 - Math.exp(-9 * t) * Math.cos(26 * t);

export interface RigProps {
  readonly shape: Shape;
  /** Teeth on the comb: looks per cycle. */
  readonly teeth: number;
  readonly bits: number;
  /** What they read, once the comb has passed. */
  readonly codes: Int16Array | null;
  /** Seconds since the comb set off; negative while it waits. */
  readonly sweep: RefObject<number>;
  readonly seconds: number;
  /** Heights of the line through the numbers when it is not a staircase, over one width. */
  readonly through?: Float32Array | null;
  readonly live: boolean;
  /** The tape runs while the numbers are being played. */
  readonly running?: boolean;
  readonly color?: string;
  readonly onBend?: (shape: Shape) => void;
}

/**
 * A felt screen with one glowing string across it. A comb hangs above: each tooth comes down onto the
 * string, the height it finds snaps to the nearest shelf, and the number of that shelf drops onto
 * the tape below. Everything drawn here is read from the same numbers the loudspeaker gets.
 */
export function Rig({ shape, teeth: n, bits, codes, sweep, seconds, through = null, live, running = false, color = '#ffb65c', onBend }: RigProps) {
  const curve = curveOf(shape);
  const string = useRibbon(POINTS, color, 0.24, 1.55, 0.15);
  const steps = useRibbon(MOST * 2, '#5fe3f2', 0.15, 1.15, 0.2);
  const pins = useRef<THREE.InstancedMesh>(null), beads = useRef<THREE.InstancedMesh>(null), shelves = useRef<THREE.InstancedMesh>(null), cards = useRef<THREE.InstancedMesh>(null);
  const carriage = useRef<THREE.Group>(null), finger = useRef<THREE.Mesh>(null), root = useRef<THREE.Group>(null);
  const figures = useMemo(() => figureCards(CARDS, '#ffe9c4'), []);
  useEffect(() => () => figures.dispose(), [figures]);

  /* the string is a row of ninety-six small weights on springs, tied to its neighbours */
  const body = useMemo(() => ({ y: Float64Array.from(shape), v: new Float64Array(KNOTS), still: false }), []);
  useEffect(() => {
    body.still = false;
  }, [shape, body]);
  const moved = useRef({ hit: -1, snap: 9, roll: 0, codes: null as Int16Array | null });
  const point = useRef<{ u: number; held: boolean } | null>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);

  const mist = useMemo(() => new THREE.MeshBasicMaterial({ color: '#d9a860', transparent: true, opacity: 0.3, depthWrite: false }), []);
  useEffect(() => () => mist.dispose(), [mist]);
  const levels = 2 ** bits;
  useLayoutEffect(() => {
    const mesh = shelves.current!;
    mesh.count = Math.min(256, levels);
    for (let i = 0; i < mesh.count; i += 1) mesh.setMatrixAt(i, m.makeScale(W, Math.max(0.006, 0.02 - bits * 0.0018), 0.02).setPosition(0, heightOf(i - levels / 2, bits) * A, -0.1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mist.opacity = bits <= 4 ? 0.34 : 0.34 * (4 / bits) ** 2.4;
  }, [bits, levels, m, mist]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 1 / 30), calm = stageBridge.motionReduced();
    const { y, v } = body;
    if (!body.still) {
      let move = 0;
      const sub = calm ? 1 : 3, h = dt / sub;
      for (let s = 0; s < sub; s += 1) for (let k = 0; k < KNOTS; k += 1) {
        if (calm) {
          y[k] = shape[k];
          continue;
        }
        const off = y[k] - shape[k], a = y[(k + KNOTS - 1) % KNOTS] - shape[(k + KNOTS - 1) % KNOTS], b = y[(k + 1) % KNOTS] - shape[(k + 1) % KNOTS];
        v[k] += (-off * 420 + (a + b - 2 * off) * 900 - v[k] * 13) * h;
        y[k] += v[k] * h;
        move = Math.max(move, Math.abs(off), Math.abs(v[k]) * 0.02);
      }
      body.still = move < 4e-4;
      for (let p = 0; p < POINTS; p += 1) {
        let sum = 0;
        for (let k = 0; k < KNOTS; k += 1) sum += y[k] * weights[p * KNOTS + k];
        string.x[p] = LEFT + (W * p) / (POINTS - 1);
        string.y[p] = sum * A;
      }
      string.draw(POINTS);
    }

    const t = sweep.current, state = moved.current;
    const sweeping = t >= 0 && t < seconds;
    // a tape measured again without the comb: the beads leave the string together and snap anew
    if (state.codes !== codes) {
      state.codes = codes;
      state.snap = sweeping || calm ? 9 : 0;
    }
    state.snap += dt;
    if (!sweeping) state.hit = -1;
    state.roll = running && !calm ? (state.roll + dt * 0.9) % W : state.roll * Math.exp(-dt * 5);

    const gap = W / n, r = Math.min(0.085, gap * 0.34), thin = Math.min(0.045, gap * 0.45);
    const pm = pins.current!, bm = beads.current!;
    pm.count = n;
    bm.count = codes || sweeping ? n : 0;
    for (let i = 0; i < n; i += 1) {
      const x = LEFT + i * gap;
      const real = curve[Math.round((i * FINE) / n)] * A;
      const since = sweeping ? t - hitTime(i, n, seconds) : 9;
      const down = sweeping ? THREE.MathUtils.smoothstep(since, -0.16, 0) * (1 - THREE.MathUtils.smoothstep(since, 0.12, 0.5)) : 0;
      const tip = REST + (real - REST) * down;
      pm.setMatrixAt(i, m.makeScale(thin, RAIL - tip, thin).setPosition(x, tip, 0.06));
      if (!bm.count) continue;
      const age = sweeping ? since : state.snap - (i / n) * 0.25;
      const step = codes ? heightOf(codes[i], bits) * A : real;
      const at = age < 0 ? real : real + (step - real) * (age > 1.2 ? 1 : bounce(Math.max(0, age - 0.06)));
      const show = sweeping && since < 0 ? 0 : 1;
      m.makeScale(r * show, r * show, r * show).setPosition(x, at, 0.09);
      bm.setMatrixAt(i, m);
      if (sweeping && since >= 0 && i > state.hit) {
        state.hit = i;
        sfx('tick', { gain: 0.5, pitch: 0.75 * 2 ** (real / A), pan: (x / W) * 0.8 });
      }
    }
    pm.instanceMatrix.needsUpdate = bm.instanceMatrix.needsUpdate = true;

    /* numbers on the tape */
    const cm = cards.current!, { every, height } = figuresFor(n, bits);
    const shown = codes ? Math.min(CARDS, Math.ceil(n / every)) : 0;
    cm.count = shown;
    for (let k = 0; k < shown; k += 1) {
      const i = k * every;
      const since = sweeping ? t - hitTime(i, n, seconds) - 0.32 : 9;
      const fall = THREE.MathUtils.clamp(since / 0.42, 0, 1);
      let x = LEFT + i * gap + state.roll;
      if (x > -LEFT) x -= W;
      const from = heightOf(codes![i], bits) * A;
      m.makeScale(height, since < 0 ? 0 : height, 1).setPosition(x, from + (TAPE - from) * fall * fall, 0.14 - 0.05 * fall);
      cm.setMatrixAt(k, m);
      figures.figure.setX(k, codes![i]);
      // fades where the tape goes over its rollers
      figures.glow.setX(k, (1 + 1.1 * (1 - fall)) * Math.min(1, (x - LEFT + 0.32) / 0.3, (0.1 - LEFT - x) / 0.3));
    }
    cm.instanceMatrix.needsUpdate = figures.figure.needsUpdate = figures.glow.needsUpdate = true;

    const cut = sweeping ? 0 : codes ? THREE.MathUtils.clamp(state.snap * 1.6 + (state.snap >= 9 ? 1 : 0), 0, 1) : 0;
    steps.material.uniforms.show.value = cut;
    if (cut > 0 && codes) {
      if (through) {
        const last = Math.min(steps.max, through.length);
        for (let i = 0; i < last; i += 1) (steps.x[i] = LEFT + (W * i) / (last - 1)), (steps.y[i] = through[i] * A);
        steps.draw(last);
      } else steps.draw(stairs(steps, n, LEFT, -LEFT, (i) => heightOf(codes[i], bits) * A));
    }
    string.material.uniforms.show.value = codes && !sweeping ? 0.62 : 1;

    const at = sweeping ? THREE.MathUtils.clamp((t - LEAD) / (seconds - LEAD - TAIL), 0, 1) : 0;
    carriage.current!.position.x += (LEFT + at * W - carriage.current!.position.x) * (calm || sweeping ? 1 : 1 - Math.exp(-6 * dt));

    const f = finger.current!, p = point.current;
    f.visible = p !== null;
    if (p) f.position.set(LEFT + p.u * W, string.y[Math.round(p.u * (POINTS - 1))], 0.1);
  });

  /* pulling */
  const active = live && Boolean(onBend);
  const { handlers } = useHot(active, 'ns-resize');
  const begin = useBenchDrag(active);
  const place = (e: { point: THREE.Vector3 }) => root.current!.worldToLocal(e.point.clone());
  const grab = (e: ThreeEvent<PointerEvent>) => {
    const u = THREE.MathUtils.clamp((place(e).x - LEFT) / W, 0.05, 0.95), base = shape;
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    // the string keeps its distance from the finger, wherever it was taken
    const grip = place(e).y / A - curve[Math.round(u * FINE) % FINE];
    const reach = Math.abs(grip) < 0.35 ? grip : 0;
    let sent = 9;
    point.current = { u, held: true };
    begin(e, {
      plane,
      move(p) {
        const h = THREE.MathUtils.clamp(g.worldToLocal(p.clone()).y / A - reach, -TOP, TOP);
        if (Math.abs(h - sent) < 0.006) return;
        const first = sent === 9;
        sent = h;
        if (!first || !reach) onBend!(pull(base, u, h));
      },
      finish() {
        point.current = null;
        sfx('pluck', { gain: 0.6 });
      },
    });
  };
  return (
    <group ref={root} position={[...RIG_AT]}>
      <Frame />
      <instancedMesh ref={shelves} args={[slab, mist, 256]} frustumCulled={false} />
      <mesh geometry={string.geometry} material={string.material} frustumCulled={false} renderOrder={3} position={[0, 0, 0.02]} />
      <mesh geometry={steps.geometry} material={steps.material} frustumCulled={false} renderOrder={4} position={[0, 0, 0.05]} />
      <instancedMesh ref={pins} args={[pin, material('enamel', '#f3cf8d'), MOST]} frustumCulled={false} castShadow={false} />
      <instancedMesh ref={beads} args={[ball, undefined, MOST]} frustumCulled={false}>
        <meshStandardMaterial color="#c9f6ff" emissive="#4fd8ee" emissiveIntensity={1.3} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={cards} args={[figures.geometry, figures.material, CARDS]} frustumCulled={false} renderOrder={6} />
      <group ref={carriage} position={[LEFT, RAIL + 0.02, 0.06]}>
        <Block mat="brass" size={[0.5, 0.3, 0.34]} bevel={0.05} />
        <mesh position={[0, 0.0, 0.18]}>
          <circleGeometry args={[0.07, 20]} />
          <meshBasicMaterial color="#ff5b46" toneMapped={false} />
        </mesh>
      </group>
      <mesh ref={finger} visible={false}>
        <torusGeometry args={[0.15, 0.025, 10, 32]} />
        <meshBasicMaterial color="#fff2d6" toneMapped={false} />
      </mesh>
      {onBend ? (
        <mesh
          visible={false}
          position={[0, 0, 0.12]}
          {...handlers}
          onPointerMove={active ? (e) => void (point.current?.held || (point.current = { u: THREE.MathUtils.clamp((place(e).x - LEFT) / W, 0.05, 0.95), held: false })) : undefined}
          onPointerLeave={() => void (point.current?.held || (point.current = null))}
          onPointerDown={active ? grab : undefined}
        >
          <planeGeometry args={[W, A * 2.1]} />
        </mesh>
      ) : null}
    </group>
  );
}

/** The screen itself: a movable felt baffle on feet, with brass pegs for the string and rollers for the tape. */
export function Frame({ tape = true, rail = true }: { tape?: boolean; rail?: boolean }) {
  const feet = ROOM.floor - RIG_AT[1];
  return (
    <group>
      <Block mat="felt" tint="#17211f" size={[W + 0.5, 5.0, 0.2]} position={[0, -0.24, -0.26]} cast={false} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="walnut" tint="#c9b49c" size={[0.34, 5.5, 0.5]} position={[s * (W / 2 + 0.4), -0.24, -0.2]} bevel={0.07} />
          <Block mat="walnut" tint="#a08b76" size={[0.4, -feet - 2.9, 0.42]} position={[s * (W / 2 + 0.4), (feet - 2.95) / 2, -0.2]} bevel={0.06} />
          <Block mat="blackSteel" size={[0.7, 0.16, 2.2]} position={[s * (W / 2 + 0.4), feet + 0.08, -0.2]} bevel={0.05} />
          <mesh material={material('brass')} position={[s * (W / 2 + 0.16), 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.14, 0.34, 24]} />
          </mesh>
          {/* the tape turns the corner here */}
          {tape ? (
            <mesh material={material('steel')} position={[s * (W / 2 + 0.34), TAPE, 0.06]} castShadow>
              <cylinderGeometry args={[0.13, 0.13, 0.62, 28]} />
            </mesh>
          ) : null}
        </group>
      ))}
      <Block mat="walnut" tint="#c9b49c" size={[W + 1.14, 0.3, 0.5]} position={[0, 2.42, -0.2]} bevel={0.07} />
      <Block mat="walnut" tint="#c9b49c" size={[W + 1.14, 0.3, 0.5]} position={[0, -2.84, -0.2]} bevel={0.07} />
      {rail ? <Block mat="brass" size={[W + 0.4, 0.12, 0.14]} position={[0, RAIL + 0.02, 0.04]} bevel={0.03} /> : null}
      {tape ? <Block mat="plastic" tint="#3a2014" size={[W + 0.5, 0.52, 0.03]} position={[0, TAPE, 0.04]} bevel={0.01} cast={false} /> : null}
    </group>
  );
}

const BLANK: readonly DisplayLine[] = [];
/** The lit sign between the feet of the screen: the one place that says what is going on. */
export function Readout({ lines, pairs }: { lines?: readonly DisplayLine[]; pairs?: readonly DisplayLine[] }) {
  const wide = pairs ? W + 0.2 : 6.6;
  return (
    <group position={[RIG_AT[0], -0.06, RIG_AT[2] + 0.12]} rotation={[-0.12, 0, 0]}>
      <GlassDisplay width={wide} height={1.06} position={[0, 0, 0]} lines={lines ?? BLANK} />
      {pairs?.map((l, i) => (
        <Engraving key={i} glow align="left" text={l.text} height={l.size} color={l.color} weight={600} position={[i % 2 ? 0.1 : -W / 2 + 0.02, i < 2 ? 0.25 : -0.23, 0.012]} />
      ))}
      {[-1, 1].map((s) => (
        <Block key={s} mat="blackSteel" size={[0.14, 0.5, 0.1]} position={[s * (wide / 2 - 0.6), 0.74, -0.14]} bevel={0.03} cast={false} />
      ))}
    </group>
  );
}
