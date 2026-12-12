import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, glowColor, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { binaryProbes, MS_PER_COMPARE, SHELF, SHELF_SIZE, TARGET, TARGET_INDEX, searchFinished, type SearchAction, type SearchState } from '../levels/searchRuntime.ts';
import { ease, useReplayClock } from './common.tsx';
import { motionReduced, useFollowCam } from './stageFx.tsx';
import { dampK, pickForBook, rowSpans, shelfIndexAt, springStep, type HalfPick } from './stageMath.ts';

/*
 * A wall of 30,000 books: 20 shelves × 1,500 thin spines in key order (reading order,
 * left to right, top shelf first). A glass magnifier glides to the middle record of what is
 * still in play; every halving sinks the ruled-out half and lets it go dark. The player can
 * answer on the wall itself: click the front or back half of what is left, or the magnifier
 * for "this is it" (the same `pick` actions as the panel). When few books remain, a strip in
 * front shows them one by one. Committing the sequential-search prediction sends a scanner
 * crawling along the shelves from the first book. Pass: the found book slides out of the
 * shelf, flies towards the viewer and settles there, glowing.
 */

export const A02_CAMERA = { position: [-8, 6.05, 19.3], target: [2.1, 2.1, 0] } as const;

export const ROWS = 20;
export const COLS = SHELF_SIZE / ROWS;
const BOOK_W = 0.0078;
const ROW_H = 0.34;
const TOP_Y = 7.1;
const X0 = -(COLS * BOOK_W) / 2;
const MAG_MAX = 31;
const MAG_Y = 3.0;
const MAG_Z = 2.2;
const MAG_W = 0.34;
const LENS_R = 0.36;
const LENS_Z = 0.42;
/** Where the found book comes to rest on pass, in front of the wall. */
const SETTLE: V3 = [-3.1, 4.5, 3.6];
const SETTLE_SIZE: V3 = [0.2, 1.5, 1.05];

export function bookPosition(index: number): V3 {
  const row = Math.floor(index / COLS);
  const col = index % COLS;
  return [X0 + (col + 0.5) * BOOK_W, TOP_Y - row * ROW_H, 0];
}

/** Book height from its key, so the wall has texture. */
const heightOf = (k: number) => 0.17 + ((SHELF[k] * 2654435761) % 997) / 997 * 0.1;

interface View {
  lo: number;
  hi: number;
  mid: number | null;
  found: number | null;
  past: number[];
}

function viewOf(state: SearchState): View {
  const probes = binaryProbes();
  const done = searchFinished(state);
  const past = probes.slice(0, state.picks.length).map((p) => p.index);
  if (done) {
    const f = probes[probes.length - 1].index;
    return { lo: f, hi: f, mid: null, found: f, past };
  }
  const p = probes[state.picks.length];
  return { lo: p.lo, hi: p.hi, mid: p.index, found: null, past };
}

const DARK = lerpColor(COLORS.bit0, COLORS.wafer, 0.35);

/** Fixed book spines. Halving a range only changes uniforms, even on a 30,000-record wall. */
function Spines({ view, prev, sink, flown, high }: { view: View; prev: View; sink: number; flown: boolean; high: boolean }) {
  const range = useMemo(() => new THREE.Vector4(), []);
  const probe = useMemo(() => new THREE.Vector4(), []);
  range.set(view.lo, view.hi, prev.lo, prev.hi);
  probe.set(view.mid ?? -1, view.found ?? -1, sink, flown ? 1 : 0);
  const field = useMemo(() => {
    const book = new THREE.BoxGeometry(BOOK_W * 0.82, 1, 0.16);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(book.index);
    for (const [name, attr] of Object.entries(book.attributes)) g.setAttribute(name, attr);
    const data = new Float32Array(SHELF_SIZE * 4);
    for (let i = 0; i < SHELF_SIZE; i++) {
      const [x, y] = bookPosition(i);
      data.set([x, y, heightOf(i), i], i * 4);
    }
    g.setAttribute('spine', new THREE.InstancedBufferAttribute(data, 4));
    g.instanceCount = SHELF_SIZE;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.35, toneMapped: false });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        bounds: { value: range }, probe: { value: probe },
        spineColors: { value: [COLORS.world.algo, COLORS.ink2, DARK, COLORS.gold, COLORS.green].map((c) => new THREE.Color(c)) },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
        attribute vec4 spine;
        uniform vec4 bounds, probe;
        uniform vec3 spineColors[5];
        varying vec3 tint;`)
        .replace('#include <begin_vertex>', `
        float index = spine.w;
        bool live = index >= bounds.x && index <= bounds.y;
        bool wasLive = index >= bounds.z && index <= bounds.w;
        float drop = live ? 0.0 : (wasLive ? probe.z : 1.0);
        vec3 transformed = vec3(position.x + spine.x, (position.y + 0.5) * spine.z * (1.0 - 0.55 * drop) + spine.y, position.z - 0.06 * drop);
        tint = mix(spineColors[0], spineColors[1], mod(index,13.0)/30.0);
        tint = mix(tint,spineColors[2], drop);
        if(index == probe.x) tint = spineColors[3];
        if(index == probe.y) {
          tint = spineColors[4];
          if(probe.w > 0.5) transformed = vec3(0.0);
        }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 tint;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= tint;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tint * 0.085;');
    };
    return { g, m };
  }, [range, probe]);
  useEffect(() => () => { field.g.dispose(); field.m.dispose(); }, [field]);
  return <mesh geometry={field.g} material={field.m} frustumCulled={false} receiveShadow={high} />;
}

/** Steel guides, depth stops and one pair of brass indicators for every shelf in range. */
function IndexRail({ view, high }: { view: View; high: boolean }) {
  const cells = useMemo(() => {
    const parts: CellSpec[] = [];
    const width = COLS * BOOK_W;
    for (let row = 0; row < ROWS; row++) {
      const y = TOP_Y - row * ROW_H;
      parts.push({ position: [0, y - 0.02, 0], scale: [width + 0.22, 0.04, 0.36], color: COLORS.ink3 });
      const active = row >= Math.floor(view.lo / COLS) && row <= Math.floor(view.hi / COLS);
      for (const side of [-1, 1]) {
        parts.push({ position: [side * (width / 2 + 0.19), y + 0.12, 0.21], scale: [0.15, 0.13, 0.06], color: active ? COLORS.gold : COLORS.bit0 });
        if (high) parts.push({ position: [side * (width / 2 + 0.33), y, 0.1], scale: [0.09, 0.045, 0.1], color: COLORS.ink2 });
      }
    }
    return parts;
  }, [view, high]);
  return <>
    <InstancedCells cells={cells} size={1} emissive={0.35} />
    {[-1, 1].map((side) => (
      <mesh key={side} position={[side * (COLS * BOOK_W / 2 + 0.21), TOP_Y / 2 + 0.14, -0.06]}>
        <boxGeometry args={[0.32, TOP_Y + 0.33, 0.5]} />
        <meshStandardMaterial color={COLORS.ink3} metalness={0.82} roughness={0.26} />
      </mesh>
    ))}
  </>;
}

/** When few books remain, a strip in front shows them one by one, three times as tall. */
function ZoomStrip({ view, quality }: { view: View; quality: 'high' | 'low' }) {
  const len = view.hi - view.lo + 1;
  if (len > MAG_MAX) return null;
  const xs = (k: number) => (k - view.lo - (len - 1) / 2) * MAG_W;
  const cells: CellSpec[] = [];
  for (let k = view.lo; k <= view.hi; k += 1) {
    const color = k === view.found ? COLORS.green : k === view.mid ? COLORS.gold : lerpColor(COLORS.world.algo, COLORS.ink2, ((k * 7919) % 13) / 30);
    const h = heightOf(k) * 3.2;
    cells.push({ position: [xs(k), MAG_Y + h / 2, MAG_Z], scale: [MAG_W * 0.78, h, 0.3], color });
  }
  const a = bookPosition(view.lo);
  const b = bookPosition(view.hi);
  const ends = [...new Set([view.lo, view.hi])];
  return (
    <group>
      <ChipBlock position={[0, MAG_Y - 0.06, MAG_Z]} size={[Math.max(1, len * MAG_W + 0.4), 0.08, 0.5]} color={COLORS.world.algo} glow={0.2} />
      <InstancedCells cells={cells} size={1} emissive={quality === 'low' ? 0.5 : 0.7} />
      <GlowLine points={[[a[0], a[1], 0.1], [xs(view.lo) - MAG_W / 2, MAG_Y + 0.2, MAG_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.5} dashed />
      <GlowLine points={[[b[0], b[1], 0.1], [xs(view.hi) + MAG_W / 2, MAG_Y + 0.2, MAG_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.5} dashed />
      {(view.found !== null ? [view.found] : view.mid !== null ? [...ends.filter((k) => Math.abs(k - view.mid!) * MAG_W >= 1.3), view.mid] : ends).map((k) => (
        <Label key={k} position={[xs(k), MAG_Y + heightOf(k) * 3.2 + 0.28, MAG_Z]} size="sm" tone={k === view.found ? 'green' : k === view.mid ? 'gold' : 'dim'} className="al-key">
          {SHELF[k]}
        </Label>
      ))}
    </group>
  );
}

/** Translucent strips over the shelves the sequential scanner has already read. */
function SweepOverlay({ upTo }: { upTo: number }) {
  if (upTo <= 0) return null;
  const fullRows = Math.floor(upTo / COLS);
  const rest = upTo % COLS;
  const strips: { row: number; cols: number }[] = [];
  for (let r = 0; r < fullRows; r += 1) strips.push({ row: r, cols: COLS });
  if (rest > 0) strips.push({ row: fullRows, cols: rest });
  return (
    <group>
      {strips.map((s) => {
        const w = s.cols * BOOK_W;
        return (
          <mesh key={s.row} position={[X0 + w / 2, TOP_Y - s.row * ROW_H + 0.14, 0.12]}>
            <planeGeometry args={[w, 0.3]} />
            <meshBasicMaterial color={COLORS.coral} transparent opacity={0.15} depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
}

/** x of the hover caption on a row span: near its outer end (start for the front half, end for the back half). */
function hoverLabelX([, from, to]: [number, number, number], front: boolean): number {
  const a = X0 + from * BOOK_W;
  const b = X0 + (to + 1) * BOOK_W;
  const inset = Math.min(1.3, (b - a) / 2);
  return front ? a + inset : b - inset;
}

/** Where the lens hovers for book `k`: just in front of the top of its spine. */
const lensAt = (k: number): V3 => {
  const p = bookPosition(k);
  return [p[0], p[1] + heightOf(k) * 0.6, LENS_Z];
};

/**
 * The glass magnifier that follows the probe: brass rim, glass disc, handle and a glow ring
 * that pings when it arrives. Clicking it answers "this is it". It shakes on a wrong answer.
 */
function Lens({ view, mistakes, canPick, onHit }: { view: View; mistakes: number; canPick: boolean; onHit: (e: ThreeEvent<MouseEvent>) => void }) {
  const k = view.found ?? view.mid ?? view.lo;
  const to = lensAt(k);
  const found = view.found !== null;
  const group = useRef<THREE.Group>(null);
  const target = useRef(new THREE.Vector3(...to));
  target.current.set(to[0], to[1], to[2]);
  const first = useRef(true);
  const ping = useRef(0);
  const shake = useRef(0);
  const prevK = useRef(k);
  const prevMistakes = useRef(mistakes);
  if (prevK.current !== k) {
    prevK.current = k;
    ping.current = 1;
  }
  if (prevMistakes.current !== mistakes) {
    if (mistakes > prevMistakes.current) shake.current = 1;
    prevMistakes.current = mistakes;
  }
  const mats = useMemo(
    () => ({
      rim: new THREE.MeshStandardMaterial({ color: '#b89549', metalness: 0.9, roughness: 0.22, emissive: new THREE.Color(COLORS.gold), emissiveIntensity: 0.35 }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, envMapIntensity: 1.4 }),
      glow: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 2), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
      handle: new THREE.MeshStandardMaterial({ color: '#1b1f45', metalness: 0.6, roughness: 0.35 }),
    }),
    []
  );
  const geo = useMemo(
    () => ({
      rim: new THREE.TorusGeometry(LENS_R, 0.038, 14, 56),
      glass: new THREE.CircleGeometry(LENS_R, 48),
      glow: new THREE.TorusGeometry(LENS_R + 0.06, 0.012, 8, 64),
      handle: new THREE.CylinderGeometry(0.04, 0.05, 0.62, 12),
    }),
    []
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
    },
    [mats, geo]
  );
  const tone = useRef(new THREE.Color(COLORS.gold));
  const coral = useMemo(() => new THREE.Color(COLORS.coral), []);
  const want = useMemo(() => new THREE.Color(), []);
  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    const reduced = motionReduced();
    if (first.current || reduced) {
      first.current = false;
      g.position.copy(target.current);
      ping.current = 0;
      shake.current = 0;
    } else {
      g.position.lerp(target.current, dampK(6, dt));
      ping.current = Math.max(0, ping.current - dt * 1.6);
      shake.current = Math.max(0, shake.current - dt * 2.2);
      g.position.x += Math.sin(state.clock.elapsedTime * 48) * 0.06 * shake.current;
    }
    want.set(found ? COLORS.green : COLORS.gold);
    if (shake.current > 0) want.lerp(coral, Math.min(1, shake.current * 1.5));
    tone.current.lerp(want, dampK(10, dt));
    mats.rim.emissive.copy(tone.current);
    mats.glow.color.copy(tone.current).multiplyScalar(2);
    const p = ping.current;
    // the glow ring blooms out once when the lens arrives at a new probe
    const arrive = p > 0 && p < 0.6 ? Math.sin((p / 0.6) * Math.PI) : 0;
    mats.glow.opacity = 0.55 + arrive * 0.45;
    mats.rim.emissiveIntensity = 0.35 + arrive * 0.8 + shake.current * 0.8;
  });
  const hover = (on: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (!canPick) return;
    e.stopPropagation();
    document.body.style.cursor = on ? 'pointer' : '';
  };
  return (
    <group ref={group}>
      <mesh geometry={geo.glass} material={mats.glass} onClick={onHit} onPointerOver={hover(true)} onPointerOut={hover(false)} />
      <mesh geometry={geo.rim} material={mats.rim} />
      <mesh geometry={geo.glow} material={mats.glow} />
      <mesh geometry={geo.handle} material={mats.handle} position={[LENS_R * 0.95 + 0.2, -LENS_R * 0.95 - 0.2, 0]} rotation={[0, 0, Math.PI / 4]} />
      {view.mid !== null ? (
        <Label position={[0, LENS_R + 0.5, 0]} tone="gold" size="md">
          中间：第 {view.mid + 1} 本 <span className="mono">{SHELF[view.mid]}</span>
        </Label>
      ) : view.found !== null ? (
        <Label position={[0, LENS_R + 0.5, 0]} tone="green" size="md">
          找到：第 {view.found + 1} 本，比较了 {view.past.length} 次
        </Label>
      ) : null}
    </group>
  );
}

/** Highlight strips over the half the pointer would pick (pool mounted up front). */
function HalfHighlight({ view, half }: { view: View; half: HalfPick | null }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: glowColor(COLORS.cyan, 1.2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), []);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 0.3), []);
  useEffect(
    () => () => {
      mat.dispose();
      geo.dispose();
    },
    [mat, geo]
  );
  useEffect(() => {
    const mid = view.mid ?? -1;
    const spans = half === 'left' ? rowSpans(view.lo, mid - 1, COLS) : half === 'right' ? rowSpans(mid + 1, view.hi, COLS) : [];
    refs.current.forEach((m, i) => {
      if (!m) return;
      const s = spans[i];
      if (!s) {
        m.scale.set(1e-4, 1e-4, 1);
        return;
      }
      const [row, from, to] = s;
      const w = (to - from + 1) * BOOK_W;
      m.position.set(X0 + from * BOOK_W + w / 2, TOP_Y - row * ROW_H + 0.14, 0.11);
      m.scale.set(w, 1, 1);
    });
  }, [view, half]);
  useFrame((_, dt) => {
    mat.opacity += ((half ? 0.2 : 0) - mat.opacity) * dampK(12, dt);
  });
  return (
    <group>
      {Array.from({ length: ROWS }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={geo}
          material={mat}
          scale={[1e-4, 1e-4, 1]}
          position={[0, TOP_Y, 0.11]}
        />
      ))}
    </group>
  );
}

/**
 * Pass show: the found book slides out of the shelf, flies towards the viewer growing to a
 * readable size, turns its cover to the camera and settles on a spring, glowing.
 */
function FlyingBook({ index, run, picks }: { index: number; run: boolean; picks: number }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const band = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const t = useRef(-1);
  const spring = useRef<[number, number]>([0, 0]);
  const landed = useRef(false);
  const [settled, setSettled] = useState(false);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshPhysicalMaterial({ color: '#1d6b4a', emissive: new THREE.Color(COLORS.green), emissiveIntensity: 0.3, metalness: 0.3, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
      band: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 1.8), toneMapped: false }),
      halo: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.green, 1.6), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    }),
    []
  );
  const geo = useMemo(() => ({ box: new THREE.BoxGeometry(1, 1, 1), halo: new THREE.RingGeometry(0.95, 1.02, 64) }), []);
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
    },
    [mats, geo]
  );
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), s: new THREE.Vector3(), s0: new THREE.Vector3(), s1: new THREE.Vector3(...SETTLE_SIZE) }), []);
  const h = heightOf(index);
  const start = bookPosition(index);
  v.a.set(start[0], start[1] + h / 2, 0);
  v.s0.set(BOOK_W * 0.82, h, 0.16);

  useEffect(() => {
    if (run) {
      t.current = motionReduced() ? 99 : 0;
      spring.current = [0, 0];
      landed.current = motionReduced();
    } else {
      t.current = -1;
      setSettled(false);
    }
  }, [run]);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g || !body.current || !band.current || !halo.current) return;
    if (t.current < 0) {
      g.scale.setScalar(1e-4);
      return;
    }
    g.scale.setScalar(1);
    t.current += Math.min(dt, 0.1);
    const tt = t.current;
    const SLIDE = 0.55;
    const FLY = 1.25;
    let rot = 0;
    let glow = 0.4;
    if (tt < SLIDE) {
      // slide straight out of the shelf
      const u = ease(tt / SLIDE);
      g.position.set(v.a.x, v.a.y, u * 0.5);
      v.s.copy(v.s0);
      glow = 0.3 + u * 0.4;
    } else if (tt < SLIDE + FLY) {
      // fly on an arc towards the viewer, growing and turning its cover to the camera
      const u = ease((tt - SLIDE) / FLY);
      v.b.set(v.a.x, v.a.y, 0.5).lerp(v.s.set(...SETTLE), u);
      g.position.copy(v.b);
      g.position.y += Math.sin(u * Math.PI) * 1.1;
      v.s.copy(v.s0).lerp(v.s1, u);
      rot = u * 1.09;
      glow = 0.7 + u * 0.3;
    } else {
      // settle on a spring, then float
      if (!landed.current) {
        landed.current = true;
        // arrives with some downward speed: dips below its rest, springs back, settles
        spring.current = [0, -2.4];
      }
      const x = (spring.current = springStep(spring.current[0], spring.current[1], dt, 120, 9))[0];
      const bob = Math.sin(state.clock.elapsedTime * 1.6) * 0.05;
      g.position.set(SETTLE[0], SETTLE[1] + x + (motionReduced() ? 0 : bob), SETTLE[2]);
      v.s.copy(v.s1);
      rot = 1.09;
      const since = tt - (SLIDE + FLY);
      glow = 0.5 + Math.max(0, 1 - since / 1.2) * 0.5;
      if (!settled && since > 0.3) setSettled(true);
    }
    g.rotation.y = rot;
    body.current.scale.copy(v.s);
    // a gold title band across the cover, near the top
    band.current.scale.set(v.s.x * 1.02, v.s.y * 0.08, v.s.z * 0.8);
    band.current.position.set(0, v.s.y * 0.3, 0);
    mats.body.emissiveIntensity = glow;
    const hk = tt < SLIDE + FLY ? 0 : Math.min(1, (tt - SLIDE - FLY) / 0.6);
    mats.halo.opacity = 0.7 * hk;
    halo.current.scale.setScalar(0.9 + hk * 0.15);
  });
  return (
    <group ref={group} scale={1e-4}>
      <mesh ref={body} geometry={geo.box} material={mats.body} />
      <mesh ref={band} geometry={geo.box} material={mats.band} />
      <mesh ref={halo} geometry={geo.halo} material={mats.halo} rotation={[0, -Math.PI / 2, 0]} position={[-0.25, 0, 0]} />
      {settled ? (
        <Label position={[0, 1.08, 0]} tone="green" size="md">
          学号 <span className="mono">{TARGET}</span>：第 {index + 1} 本，只比较了 {picks} 次
        </Label>
      ) : null}
    </group>
  );
}

export function BookshelfScene({ state, dispatch, quality, phase, grade, autoPlaying }: LevelViewProps<SearchState, SearchAction>) {
  const view = useMemo(() => viewOf(state), [state.picks]);
  const prev = useMemo(() => viewOf({ ...state, picks: state.picks.slice(0, Math.max(0, state.picks.length - 1)) }), [state.picks]);
  const sinkT = useReplayClock(state.picks.length, 1);
  const passed = phase === 'result' && Boolean(grade?.passed);
  const flown = passed && view.found !== null;
  const raceEnd = 5;
  const raceT = useReplayClock(state.raceTick, raceEnd);
  const racing = state.raceTick > 0;
  const scanned = racing ? Math.round(ease(raceT / (raceEnd - 0.6)) * (TARGET_INDEX + 1)) : 0;
  const scanPos = bookPosition(Math.max(0, scanned - 1));

  const midPos = view.mid !== null ? bookPosition(view.mid) : null;
  const foundPos = view.found !== null ? bookPosition(view.found) : null;
  const loPos = bookPosition(view.lo);
  const hiPos = bookPosition(view.hi);
  const remaining = view.hi - view.lo + 1;
  const wallW = COLS * BOOK_W;

  /* ---- answering on the wall ---- */
  const done = view.found !== null;
  const canPick = !autoPlaying && !done && (phase === 'play' || phase === 'result');
  const [half, setHalf] = useState<HalfPick | null>(null);
  const bookAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => shelfIndexAt(e.point.x, e.point.y, ROWS, COLS, X0, TOP_Y, ROW_H, BOOK_W);
  const halfAt = (e: ThreeEvent<PointerEvent | MouseEvent>): HalfPick | null => {
    if (!canPick || view.mid === null) return null;
    const p = pickForBook(bookAt(e), view.lo, view.hi, view.mid);
    return p === 'hit' ? null : p;
  };
  const answer = (pick: HalfPick) => {
    sfx('press', { pitch: pick === 'left' ? 0.92 : pick === 'right' ? 1.08 : 1.2, gain: 0.6 });
    dispatch({ type: 'pick', pick });
  };
  const onWallClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5) return;
    const p = halfAt(e);
    if (p) answer(p);
  };
  const onWallMove = (e: ThreeEvent<PointerEvent>) => {
    const p = halfAt(e);
    if (p !== half) setHalf(p);
    document.body.style.cursor = p ? 'pointer' : '';
  };
  const onWallOut = () => {
    setHalf(null);
    document.body.style.cursor = '';
  };
  const onLensClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5 || !canPick) return;
    answer('hit');
  };
  useEffect(() => {
    if (!canPick) setHalf(null);
  }, [canPick]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  const hoverSpans = half && view.mid !== null ? (half === 'left' ? rowSpans(view.lo, view.mid - 1, COLS) : rowSpans(view.mid + 1, view.hi, COLS)) : [];
  // caption at the far end of the half, away from the magnifier
  const hoverAnchor = hoverSpans.length ? hoverSpans[half === 'left' ? 0 : hoverSpans.length - 1] : null;

  /* ---- camera follows the probe, then the flying book ---- */
  const cam = useFollowCam(A02_CAMERA, phase);
  const camKey = useRef({ picks: state.picks.length, passed });
  useEffect(() => {
    const k = camKey.current;
    camKey.current = { picks: state.picks.length, passed };
    if (passed && !k.passed && view.found !== null) {
      cam.follow(SETTLE, 1, 0.5);
      return;
    }
    if (k.picks === state.picks.length) return;
    if (state.picks.length === 0) {
      cam.home();
      return;
    }
    const k0 = view.found ?? view.mid!;
    const p = bookPosition(k0);
    const n = Math.min(1, state.picks.length / 14);
    const point: V3 = remaining <= MAG_MAX ? [p[0] / 2, (p[1] + MAG_Y) / 2 + 0.3, 1.1] : [p[0], p[1] + 0.2, 0];
    cam.follow(point, 0.25 + 0.4 * n, 1 - 0.32 * n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.picks.length, passed]);

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.algo} />
      <IndexRail view={view} high={quality === 'high'} />
      <mesh position={[0, TOP_Y - ((ROWS - 1) * ROW_H) / 2 + 0.1, -0.14]}>
        <planeGeometry args={[wallW + 0.4, ROWS * ROW_H + 0.3]} />
        <meshStandardMaterial color={COLORS.wafer} metalness={0.2} roughness={0.9} />
      </mesh>
      <Spines view={view} prev={prev} sink={quality === 'low' || !state.picks.length ? 1 : ease(sinkT)} flown={flown} high={quality === 'high'} />
      {/* invisible pick surface over the spines: one plane, so hover stays cheap */}
      <mesh position={[0, TOP_Y + ROW_H - 0.04 - (ROWS * ROW_H) / 2, 0.1]} onClick={onWallClick} onPointerMove={onWallMove} onPointerOut={onWallOut}>
        <planeGeometry args={[wallW, ROWS * ROW_H]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <HalfHighlight view={view} half={half} />
      {hoverAnchor ? (
        <Label position={[hoverLabelX(hoverAnchor, half === 'left'), TOP_Y - hoverAnchor[0] * ROW_H + 0.16, 0.2]} tone="cyan" size="sm">
          点这里：目标{half === 'left' ? '在前半段' : '在后半段'}
        </Label>
      ) : null}

      {/* the part still in play, bracketed */}
      {view.found === null ? (
        <group>
          <GlowLine points={[[loPos[0] - BOOK_W, loPos[1] - 0.02, 0.14], [loPos[0] - BOOK_W, loPos[1] + 0.3, 0.14]]} color={COLORS.cyan} width={2.5} intensity={0.9} />
          <GlowLine points={[[hiPos[0] + BOOK_W, hiPos[1] - 0.02, 0.14], [hiPos[0] + BOOK_W, hiPos[1] + 0.3, 0.14]]} color={COLORS.cyan} width={2.5} intensity={0.9} />
        </group>
      ) : null}

      <Lens view={view} mistakes={state.mistakes} canPick={canPick} onHit={onLensClick} />

      {/* where earlier probes landed */}
      {view.past.map((k, n) => {
        const p = bookPosition(k);
        // Keep the gold / green caption readable: skip numbers that would sit underneath it.
        const anchor = midPos ?? foundPos;
        if (anchor && Math.abs(p[0] - anchor[0]) < 2.2 && p[1] > anchor[1] - 0.2 && p[1] < anchor[1] + 1.3) return null;
        return (
          <Label key={n} position={[p[0], p[1] - 0.06, 0.2]} size="sm" tone="cyan">
            {n + 1}
          </Label>
        );
      })}

      <ZoomStrip view={view} quality={quality} />
      <FlyingBook index={view.found ?? TARGET_INDEX} run={flown} picks={state.picks.length} />

      <Label position={[0, TOP_Y + 0.62, 0]} size="lg" tone="default">
        要找的学号 <span className="mono">{TARGET}</span>　剩下 {remaining.toLocaleString('en-US')} 本
      </Label>
      {canPick ? (
        <Label position={[0, TOP_Y + 0.2, 0]} size="sm" tone="dim">
          可以直接点书墙：点前半段或后半段，点放大镜表示就是它
        </Label>
      ) : null}

      {racing ? (
        <group>
          <SweepOverlay upTo={scanned} />
          <mesh position={[scanPos[0], scanPos[1] + 0.15, 0.16]}>
            <boxGeometry args={[0.05, 0.42, 0.05]} />
            <meshBasicMaterial color={COLORS.coral} toneMapped={false} />
          </mesh>
          <Label position={[X0 + wallW + 0.3, TOP_Y - ROWS * ROW_H * 0.5, 0]} tone="coral" size="md">
            顺序查找：已看 {scanned.toLocaleString('en-US')} 条，约 {((scanned * MS_PER_COMPARE) / 1000).toFixed(0)} 秒
          </Label>
        </group>
      ) : null}
    </group>
  );
}
