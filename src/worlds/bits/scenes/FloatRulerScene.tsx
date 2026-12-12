import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, Packet, lerpColor, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { decodeFloat8, encodeFloat8, formatDyadic, listFloat8Values, splitFloat8 } from '../engine/float8.ts';
import { D03_ROUNDS, orderSum, type D03Action, type D03State } from '../levels/D03.runtime.ts';
import { motionReduced, useFollowCamera, useOnChange, usePlaneDrag } from './stageKit.tsx';
import { damp, nearestIndex } from './stageMath.ts';

/*
 * Two rails. The main rail spans −7.5 … 7.5 with a tick at every one of the 129 values the
 * byte can hold: around 0 they blur into a solid band, near ±7.5 they are half a unit apart.
 * The rail behind magnifies 0 … 1 eight times so the dense part can be read.
 */

const MAIN_SCALE = 0.82;
const ZOOM_SCALE = 7.6;
const ZOOM_X0 = -3.8;
const ZOOM_Z = -3.2;
const VALUES = listFloat8Values();

export function mainX(v: number): number {
  return v * MAIN_SCALE;
}

function zoomX(v: number): number {
  return ZOOM_X0 + v * ZOOM_SCALE;
}

function tickColor(pattern: number): string {
  // Alternate two tints per exponent so the bands where the spacing doubles are visible.
  if (pattern === 0) return COLORS.ink;
  return splitFloat8(pattern).exponentField % 2 === 0 ? COLORS.gold : lerpColor(COLORS.cyan, COLORS.ink, 0.1);
}

const SORTED = VALUES.map((v) => v.value);
const ZOOM_LIST = VALUES.filter((v) => v.value >= 0 && v.value <= 1);
const ZOOM_SORTED = ZOOM_LIST.map((v) => v.value);
const MAIN_HALF = 7.5 * MAIN_SCALE + 0.2;

/**
 * Tick height (in cell units) from the local spacing: like the millimetre marks of a real
 * ruler, the fine graduations near 0 are short and the coarse ones far out are tall.
 */
export function tickHeight(i: number): number {
  const lo = SORTED[Math.max(0, i - 1)];
  const hi = SORTED[Math.min(SORTED.length - 1, i + 1)];
  const gap = (hi - lo) / (i === 0 || i === SORTED.length - 1 ? 1 : 2);
  const t = THREE.MathUtils.clamp((Math.log2(gap) + 7) / 6, 0, 1);
  return 1.4 + 4.2 * t;
}

/** Glow under the rail whose brightness is the tick density: a hot band around 0. */
function densityTexture(xs: readonly number[], x0: number, x1: number, color: string): THREE.CanvasTexture {
  const W = 512;
  const bins = new Float32Array(W);
  for (const x of xs) {
    const c = ((x - x0) / (x1 - x0)) * W;
    for (let k = Math.max(0, Math.floor(c - 60)); k < Math.min(W, Math.ceil(c + 60)); k += 1) bins[k] += Math.exp(-(((k - c) / 22) ** 2));
  }
  const max = Math.max(...bins);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = 1;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const rgb = new THREE.Color(color);
  for (let k = 0; k < W; k += 1) {
    // brightness, not alpha: the plane is additive, so black adds nothing
    const d = (bins[k] / max) ** 1.4;
    ctx.fillStyle = `rgb(${Math.round(rgb.r * 255 * d)},${Math.round(rgb.g * 255 * d)},${Math.round(rgb.b * 255 * d)})`;
    ctx.fillRect(k, 0, 1, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function DensityGlow({ xs, x0, x1, z, depth }: { xs: readonly number[]; x0: number; x1: number; z: number; depth: number }) {
  const tex = useMemo(() => densityTexture(xs, x0, x1, COLORS.gold), [xs, x0, x1]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[(x0 + x1) / 2, 0.086, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[x1 - x0, depth]} />
      <meshBasicMaterial map={tex} transparent opacity={0.7} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}

const MAIN_XS = SORTED.map(mainX);
const ZOOM_XS = ZOOM_SORTED.map(zoomX);

function Rails({ picked }: { picked: number | null }) {
  const main = useMemo<CellSpec[]>(
    () =>
      VALUES.map((v, i) => {
        const h = tickHeight(i) + (v.pattern === picked ? 2.4 : 0);
        return { position: [mainX(v.value), 0.08 + h * 0.05, 0] as V3, scale: [0.22, h, 0.22] as V3, color: v.pattern === picked ? COLORS.gold : tickColor(v.pattern) };
      }),
    [picked],
  );
  const zoom = useMemo<CellSpec[]>(
    () =>
      ZOOM_LIST.map((v) => {
        const h = tickHeight(SORTED.indexOf(v.value)) + (v.pattern === picked ? 2.4 : 0);
        return { position: [zoomX(v.value), 0.08 + h * 0.05, ZOOM_Z] as V3, scale: [0.3, h, 0.3] as V3, color: v.pattern === picked ? COLORS.gold : tickColor(v.pattern) };
      }),
    [picked],
  );
  return (
    <group>
      <ChipBlock position={[0, 0.04, 0]} size={[15.2 * MAIN_SCALE + 0.4, 0.08, 0.7]} color={COLORS.oxide2} />
      {[0, ZOOM_Z].map((z) => {
        const half = z === 0 ? MAIN_HALF : ZOOM_SCALE / 2 + 0.3;
        return (
          <group key={z} position={[0, 0, z]}>
            {[-1, 1].map((sign) => (
              <group key={sign}>
                <mesh position={[0, 0.075, sign * 0.34]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.052, 0.052, 2 * half, 10]} />
                  <meshStandardMaterial metalness={0.86} color={COLORS.ink} roughness={0.26} />
                </mesh>
                <mesh position={[sign * half, 0.15, 0]}>
                  <boxGeometry args={[0.15, 0.3, 0.83]} />
                  <meshStandardMaterial color={COLORS.ink3} metalness={0.68} roughness={0.37} />
                </mesh>
                <mesh position={[sign * half, 0.313, 0]}>
                  <boxGeometry args={[0.06, 0.026, 0.61]} />
                  <meshBasicMaterial color={COLORS.coral} toneMapped={false} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
      <DensityGlow xs={MAIN_XS} x0={-MAIN_HALF} x1={MAIN_HALF} z={0} depth={0.62} />
      <InstancedCells cells={main} size={0.1} emissive={0.9} />
      <ChipBlock position={[zoomX(0.5), 0.04, ZOOM_Z]} size={[ZOOM_SCALE + 0.6, 0.08, 0.7]} color={COLORS.oxide2} />
      <DensityGlow xs={ZOOM_XS} x0={zoomX(0) - 0.3} x1={zoomX(1) + 0.3} z={ZOOM_Z} depth={0.62} />
      <InstancedCells cells={zoom} size={0.1} emissive={0.9} />
      <GlowLine points={[[mainX(0), 0.06, -0.4], [zoomX(0), 0.06, ZOOM_Z + 0.4]]} color={COLORS.ink3} width={1} dashed />
      <GlowLine points={[[mainX(1), 0.06, -0.4], [zoomX(1), 0.06, ZOOM_Z + 0.4]]} color={COLORS.ink3} width={1} dashed />
      {[-6, -4, -2, 0, 2, 4, 6].map((v) => (
        <Label key={v} position={[mainX(v), 0.05, 0.75]} tone="dim" size="sm">
          {v}
        </Label>
      ))}
      <Label position={[mainX(7.5), 0.05, 0.75]} tone="dim" size="sm">
        7.5
      </Label>
      <Label position={[mainX(-7.5), 0.05, 0.75]} tone="dim" size="sm">
        −7.5
      </Label>
      {[
        [5.75, '每格 1/2'],
        [3, '每格 1/4'],
      ].map(([v, text]) => (
        <Label key={text} position={[mainX(v as number), 0.05, 1.25]} tone="gold" size="sm">
          {text}
        </Label>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <Label key={`z${v}`} position={[zoomX(v), 0.05, ZOOM_Z - 0.7]} tone="dim" size="sm">
          {formatDyadic(v)}
        </Label>
      ))}
      <Label position={[zoomX(0.5), 1.25, ZOOM_Z]} tone="dim" size="sm">
        放大 0 到 1
      </Label>
    </group>
  );
}

/** Downward pointer hovering over a value on both rails. */
function Pin({ value, color, label, height = 1.1, tone }: { value: number; color: string; label?: string; height?: number; tone: 'gold' | 'cyan' | 'coral' }) {
  const inZoom = value >= 0 && value <= 1;
  const spots: V3[] = [[mainX(value), height, 0]];
  if (inZoom) spots.push([zoomX(value), height, ZOOM_Z]);
  return (
    <group>
      {spots.map((p, i) => (
        <group key={i} position={[...p]}>
          <mesh rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.16, 0.36, 16]} />
            <meshBasicMaterial color={glowColor(color, 2)} toneMapped={false} />
          </mesh>
          {label && (i === 1 || !inZoom) ? (
            <Label position={[0, 0.5, 0]} tone={tone} size="sm">
              {label}
            </Label>
          ) : null}
        </group>
      ))}
    </group>
  );
}

/** The byte as eight small tiles: sign (coral), exponent (cyan), mantissa (gold). */
function ByteTiles({ pattern, position, onToggle }: { pattern: number; position: V3; onToggle?: (bit: number) => void }) {
  return (
    <group position={[...position]}>
      {Array.from({ length: 8 }, (_, pos) => {
        const bit = 7 - pos;
        const on = ((pattern >> bit) & 1) === 1;
        const tint = pos === 0 ? COLORS.coral : pos < 4 ? COLORS.cyan : COLORS.gold;
        const x = (pos - 3.5) * 0.62 + (pos >= 1 ? 0.18 : 0) + (pos >= 4 ? 0.18 : 0);
        return (
          <ChipBlock
            key={bit}
            position={[x, 0, 0]}
            size={[0.52, 0.52, 0.18]}
            color={on ? tint : COLORS.bit0}
            glow={on ? 0.9 : 0.05}
            onClick={
              onToggle
                ? (e) => {
                    e.stopPropagation();
                    onToggle(bit);
                  }
                : undefined
            }
          />
        );
      })}
      <Label position={[-2.95, 0, 0]} tone="dim" size="sm">
        符号
      </Label>
      <Label position={[-0.6, 0.5, 0]} tone="cyan" size="sm">
        阶码 excess-4
      </Label>
      <Label position={[1.55, 0.5, 0]} tone="gold" size="sm">
        尾数 .mmmm
      </Label>
    </group>
  );
}

/* ---------------- cursor carriage, pass sweep ---------------- */

/** Level framing (D03.level.tsx uses it too). */
export const D03_CAMERA = { position: [2.7, 11.5, 12.2], target: [2.7, -1.9, -1.8] } as const;
const CENTRE: V3 = [0, 0.3, -1.6];

/** Glass saddle riding the rail at the picked value; damped so a drag glides from tick to tick. */
function Cursor({ value, show, dragging }: { value: number; show: boolean; dragging: { current: boolean } }) {
  const main = useRef<THREE.Group>(null);
  const zoom = useRef<THREE.Group>(null);
  const live = useRef({ value, show });
  live.current = { value, show };
  const mats = useMemo(
    () => ({
      glass: new THREE.MeshPhysicalMaterial({ color: '#cfe9ff', transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false }),
      line: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 2.6), toneMapped: false }),
      grip: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 1.6), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const k = useRef({ x: 0, zx: zoomX(0), s: 0, zs: 0, init: false });
  useFrame((_, dt) => {
    const st = k.current;
    const { value: v, show: on } = live.current;
    const reduced = motionReduced();
    const tx = mainX(v);
    const tzx = zoomX(THREE.MathUtils.clamp(v, 0, 1));
    const inZoom = v >= 0 && v <= 1;
    if (!st.init || reduced) {
      st.x = tx;
      st.zx = tzx;
      st.init = true;
    }
    st.x = damp(st.x, tx, 16, dt);
    st.zx = damp(st.zx, tzx, 16, dt);
    st.s = reduced ? (on ? 1 : 0) : damp(st.s, on ? 1 : 0, 9, dt);
    st.zs = reduced ? (on && inZoom ? 1 : 0) : damp(st.zs, on && inZoom ? 1 : 0, 9, dt);
    const lift = dragging.current ? 0.08 : 0;
    main.current?.position.set(st.x, lift, 0);
    main.current?.scale.setScalar(Math.max(0.001, st.s));
    zoom.current?.position.set(st.zx, lift, ZOOM_Z);
    zoom.current?.scale.setScalar(Math.max(0.001, st.zs));
  });
  const saddle = (
    <>
      <mesh material={mats.glass} position={[0, 0.42, 0]}>
        <boxGeometry args={[0.34, 0.68, 0.98]} />
      </mesh>
      <mesh material={mats.line} position={[0, 0.42, 0]}>
        <boxGeometry args={[0.022, 0.7, 1]} />
      </mesh>
      <mesh position={[0, 0.81, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.68, 12]} />
        <meshStandardMaterial metalness={0.85} color={COLORS.ink} roughness={0.25} />
      </mesh>
      {[-0.24, 0, 0.24].map((dz) => (
        <mesh key={dz} material={mats.grip} position={[0, 0.81, dz]}>
          <torusGeometry args={[0.12, 0.016, 5, 14]} />
        </mesh>
      ))}
    </>
  );
  return (
    <group>
      <group ref={main}>{saddle}</group>
      <group ref={zoom}>{saddle}</group>
    </group>
  );
}

const SWEEP_S = 1.7;

function curtainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  for (let x = 0; x < 64; x += 1)
    for (let y = 0; y < 32; y += 1) {
      const a = Math.exp(-(((x - 31.5) / 9) ** 2)) * (1 - y / 31) ** 1.5;
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pass show: a curtain of light runs the length of both rails and leaves them lit. */
function PassSweep({ passed }: { passed: boolean }) {
  const t = useRef(-1);
  const refs = { mc: useRef<THREE.Mesh>(null), mt: useRef<THREE.Mesh>(null), zc: useRef<THREE.Mesh>(null), zt: useRef<THREE.Mesh>(null) };
  const res = useMemo(() => {
    const tex = curtainTexture();
    const curtain = () => new THREE.MeshBasicMaterial({ map: tex, color: glowColor('#fff4d6', 2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const trail = () => new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 1.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    return { tex, mc: curtain(), zc: curtain(), mt: trail(), zt: trail(), plane: new THREE.PlaneGeometry(0.9, 1.6).translate(0, 0.8, 0), bar: new THREE.BoxGeometry(1, 0.025, 0.66).translate(0.5, 0, 0) };
  }, []);
  useEffect(
    () => () => {
      res.tex.dispose();
      [res.mc, res.zc, res.mt, res.zt, res.plane, res.bar].forEach((r) => r.dispose());
    },
    [res],
  );
  useEffect(() => {
    t.current = passed ? (motionReduced() ? SWEEP_S + 1 : 0) : -1;
  }, [passed]);
  useFrame((_, dt) => {
    if (t.current >= 0) t.current += dt;
    const run = (u: number, x0: number, x1: number, curtain: THREE.Mesh | null, trail: THREE.Mesh | null, cm: THREE.MeshBasicMaterial, tm: THREE.MeshBasicMaterial) => {
      const p = THREE.MathUtils.clamp(u, 0, 1);
      const on = t.current >= 0 && u > 0;
      const x = x0 + (x1 - x0) * p;
      if (curtain) {
        curtain.visible = on && u < 1.15;
        curtain.position.x = x;
      }
      cm.opacity = on ? Math.min(1, (1.15 - u) * 4) : 0;
      if (trail) {
        trail.visible = on;
        trail.scale.x = Math.max(0.001, x - x0);
      }
      tm.opacity = on ? (u < 1 ? 0.55 : 0.2 + 0.35 * Math.exp(-(u - 1) * 3)) : 0;
    };
    const u = t.current / SWEEP_S;
    run(u, -MAIN_HALF, MAIN_HALF, refs.mc.current, refs.mt.current, res.mc, res.mt);
    run((u - 0.45) / 0.55, zoomX(0) - 0.3, zoomX(1) + 0.3, refs.zc.current, refs.zt.current, res.zc, res.zt);
  });
  return (
    <group>
      <mesh ref={refs.mc} geometry={res.plane} material={res.mc} visible={false} />
      <mesh ref={refs.mt} geometry={res.bar} material={res.mt} position={[-MAIN_HALF, 0.095, 0]} visible={false} />
      <mesh ref={refs.zc} geometry={res.plane} material={res.zc} position={[0, 0, ZOOM_Z]} visible={false} />
      <mesh ref={refs.zt} geometry={res.bar} material={res.zt} position={[zoomX(0) - 0.3, 0.095, ZOOM_Z]} visible={false} />
    </group>
  );
}

export function FloatRulerScene({ state, dispatch, autoPlaying, phase, grade }: LevelViewProps<D03State, D03Action>) {
  const round = D03_ROUNDS[state.round];
  const bytePos: V3 = [0, 1.4, ZOOM_Z - 2.2];
  const passed = phase === 'result' && Boolean(grade?.passed);
  let content: ReactNode = null;
  let picked: number | null = null;
  /** Value the action is about right now (camera follows it). */
  let focusValue: number | null = null;

  if (round.kind === 'encode') {
    const p = state.patterns[state.round];
    const stored = decodeFloat8(p);
    const best = encodeFloat8(round.target);
    focusValue = stored;
    content = (
      <group>
        <ByteTiles pattern={p} position={bytePos} onToggle={autoPlaying ? undefined : (bit) => dispatch({ type: 'toggle', bit })} />
        <Pin value={round.target} color={COLORS.gold} tone="gold" label={`目标 ${formatDyadic(round.target)}`} height={1.5} />
        <Pin value={stored} color={COLORS.cyan} tone="cyan" label={`字节里 ${formatDyadic(stored)}`} height={0.95} />
        {stored !== round.target ? (
          <GlowLine points={[[mainX(stored), 0.12, 0.45], [mainX(round.target), 0.12, 0.45]]} color={COLORS.coral} width={4} />
        ) : null}
        {p === best.pattern && best.status === 'truncated' ? (
          <Label position={[mainX(round.target), 2.3, 0]} tone="coral" size="sm">
            丢掉的 {best.lostBits}：误差 {formatDyadic(best.error)}
          </Label>
        ) : null}
      </group>
    );
  } else if (round.kind === 'decode') {
    picked = state.picks[state.round];
    focusValue = picked === null ? null : decodeFloat8(picked);
    content = (
      <group>
        <ByteTiles pattern={round.pattern} position={bytePos} />
        {picked !== null ? <Pin value={decodeFloat8(picked)} color={COLORS.gold} tone="gold" label={`你选 ${formatDyadic(decodeFloat8(picked))}`} height={1.5} /> : null}
        <Label position={[0, 0.5, ZOOM_Z - 2.2]} tone="dim" size="sm">
          拖动标尺上的游标，或点刻度选出它的值
        </Label>
      </group>
    );
  } else {
    const sum = orderSum(state);
    const values = state.order.map((i) => round.values[i]);
    let acc = values[0];
    focusValue = sum.stored;
    content = (
      <group>
        {values.map((v, k) => (
          <group key={k}>
            <ChipBlock position={[-5 + k * 1.7, 1.4, ZOOM_Z - 2.2]} size={[1.4, 0.6, 0.3]} color={v > 1 ? COLORS.world.cpu : COLORS.cyan} glow={0.5} />
            <Label position={[-5 + k * 1.7, 1.4, ZOOM_Z - 1.9]} tone="default" size="sm">
              {k === 0 ? '' : '+ '}
              {formatDyadic(v)}
            </Label>
          </group>
        ))}
        <Pin value={acc} color={COLORS.ink2} tone="cyan" height={0.9} />
        {sum.steps.map((st, k) => {
          const from = acc;
          acc = st.result.stored;
          const lost = st.result.stored !== st.exact;
          const showLabel = k === sum.steps.length - 1 || sum.steps[k + 1].result.stored !== st.result.stored;
          return (
            <group key={k}>
              <Packet from={[mainX(from), 1.2, 0]} to={[mainX(st.result.stored), 1.2, 0]} trigger={`${state.tick}-${k}`} color={lost ? COLORS.coral : COLORS.cyan} duration={0.9} arc={1.2} />
              <Pin value={st.result.stored} color={lost ? COLORS.coral : COLORS.cyan} tone={lost ? 'coral' : 'cyan'} height={1.1 + k * 0.55} label={!showLabel ? undefined : lost ? `${formatDyadic(st.exact)} 存成 ${formatDyadic(st.result.stored)}` : `存下 ${formatDyadic(st.result.stored)}`} />
            </group>
          );
        })}
        <Label position={[4.2, 1.4, ZOOM_Z - 2.2]} tone={sum.stored === sum.exact ? 'green' : 'coral'} size="lg">
          结果 {formatDyadic(sum.stored)}（准确值 {formatDyadic(sum.exact)}）
        </Label>
      </group>
    );
  }

  /* direct manipulation: drag (or click) anywhere on a rail in a decode round to move the cursor */
  const canDrag = round.kind === 'decode' && !autoPlaying;
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const rail = useRef<'main' | 'zoom'>('main');
  const drag = usePlaneDrag(
    (pt, first) => {
      if (first) rail.current = pt.z < ZOOM_Z / 2 ? 'zoom' : 'main';
      const zoom = rail.current === 'zoom';
      const list = zoom ? ZOOM_LIST : VALUES;
      const v = zoom ? (pt.x - ZOOM_X0) / ZOOM_SCALE : pt.x / MAIN_SCALE;
      const pattern = list[nearestIndex(zoom ? ZOOM_SORTED : SORTED, v)].pattern;
      if (pattern === pickedRef.current) return;
      pickedRef.current = pattern;
      sfx('tick', { pitch: 0.9 + THREE.MathUtils.clamp(v, -8, 8) / 40, gain: 0.45 });
      dispatch({ type: 'pickValue', pattern });
    },
    () => {
      if (pickedRef.current !== null) cam.follow([mainX(decodeFloat8(pickedRef.current)), 0.5, 0], 0.3, 0.9);
    },
  );
  const cam = useFollowCamera(D03_CAMERA, CENTRE, phase, () => drag.dragging.current);
  const lastRound = useRef(state.round);
  useOnChange(state.round, () => cam.home());
  useOnChange(`${state.round}|${focusValue}`, () => {
    const same = lastRound.current === state.round;
    lastRound.current = state.round;
    if (same && focusValue !== null) cam.follow([mainX(focusValue), 0.5, 0], 0.3, 0.9);
  });
  useOnChange(passed, () => passed && cam.home());

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.bits} />
      <group
        onPointerDown={canDrag ? (e) => drag.start(e, 0.3) : undefined}
        onPointerOver={canDrag ? () => (document.body.style.cursor = 'grab') : undefined}
        onPointerOut={canDrag ? () => (document.body.style.cursor = '') : undefined}
      >
        <Rails picked={picked} />
        {/* generous invisible grab strips over both rails */}
        <mesh position={[0, 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[MAIN_HALF * 2 + 0.4, 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh position={[zoomX(0.5), 0.3, ZOOM_Z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[ZOOM_SCALE + 0.8, 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <Cursor value={picked === null ? 0 : decodeFloat8(picked)} show={round.kind === 'decode'} dragging={drag.dragging} />
      <PassSweep passed={passed} />
      {content}
    </group>
  );
}
