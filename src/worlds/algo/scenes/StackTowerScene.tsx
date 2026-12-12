import { RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, Packet, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { stackAt } from '../engine/recursion.ts';
import { REC_PROGRAMS, beats, programOf, replayUnlocked, traceOf, type RecAction, type RecProgramId, type RecState } from '../levels/recursionRuntime.ts';
import { motionReduced, useFollowCam } from './stageFx.tsx';
import { dampK, dropCurve, springStep } from './stageMath.ts';

/*
 * The call stack as a tower of glass plates: every activation is a plate stacked on the one
 * that called it. A call drops a new plate on top on a spring (it overshoots and settles); a
 * return first lets a glowing token carrying the value fall down to the caller's plate, then
 * lifts the finished plate off. Each print shoots a packet from the plate that printed to the
 * next slot of the output tape on the right, so Test1 (print, then call) fills the tape on the
 * way up and Test2 (call, then print) only on the way down. Clicking the tower steps the replay.
 * Pass: the deepest tower of the lesson (Factorial) builds up and unwinds once more.
 */

export const A04_CAMERA = { position: [1.2, 3.4, 11.5], target: [1.2, 0.5, 0.6] } as const;

const PLATE: V3 = [3.0, 0.36, 1.5];
const GAP = 0.62;
const TOWER_X = -1.6;
const TAPE_X0 = 1.2;
const TAPE_Y = 0.32;
const TAPE_Z = 0.9;
const SLOT = 0.62;
const TOKEN_X = TOWER_X + 1.08;
const TOKEN_Z = 0.5;
const DROP_S = 0.42;
const POP_HOLD = 0.38;
const SHOW_N = traceOf('factorial').result.maxFrames;
const MAX_SLOTS = Math.max(SHOW_N, ...REC_PROGRAMS.map((p) => traceOf(p.id as RecProgramId).result.maxFrames));

export const slabY = (depth: number) => 0.35 + depth * GAP;
const tapeSlot = (k: number): V3 => [TAPE_X0 + k * SLOT, TAPE_Y + 0.25, TAPE_Z];

interface Slot {
  on: boolean;
  off: number;
  vel: number;
  fade: number;
  /** Seconds since the plate started popping, −1 when not popping. */
  pop: number;
  hold: number;
  /** Seconds since this plate's return token started falling, −1 when none. */
  tok: number;
  landed: boolean;
  flash: number;
}

const newSlot = (on: boolean): Slot => ({ on, off: 0, vel: 0, fade: on ? 1 : 0, pop: -1, hold: 0, tok: -1, landed: false, flash: 0 });

const TONES = { blue: new THREE.Color(COLORS.world.algo), gold: new THREE.Color(COLORS.gold), green: new THREE.Color(COLORS.green) };
const SHOW_PUSH = 0.16;
const SHOW_POP = 0.36;
const SHOW_UNWIND = SHOW_N * SHOW_PUSH + 0.6;
const SHOW_END = SHOW_UNWIND + SHOW_N * SHOW_POP + 0.9;

export function StackTowerScene({ state, dispatch, quality, phase, grade, autoPlaying }: LevelViewProps<RecState, RecAction>) {
  const program = programOf(state.program);
  const trace = traceOf(state.program);
  const unlocked = replayUnlocked(state);
  const cursor = unlocked ? state.cursor : 0;
  const frames = useMemo(() => stackAt(trace.events, cursor), [trace, cursor]);
  const ev = cursor > 0 ? trace.events[cursor - 1] : null;
  const prints = trace.events.slice(0, cursor).filter((e) => e.kind === 'print');
  const total = trace.result.output.length;
  const param = program.procs[program.entry].param;
  const finished = cursor >= trace.events.length;
  const popped = ev?.kind === 'return' ? ev : null;
  const top = frames.length - 1;
  const passed = phase === 'result' && Boolean(grade?.passed);
  const canStep = unlocked && !autoPlaying && (phase === 'play' || phase === 'result');

  /* ---- plate pool: mounted once, animated through refs ---- */
  const slots = useRef<Slot[]>(Array.from({ length: MAX_SLOTS }, (_, d) => newSlot(d < frames.length)));
  const mats = useMemo(
    () =>
      Array.from({ length: MAX_SLOTS }, () => ({
        // glass with a muted sheen: at grazing angles a bright studio reflection would wash the data colour out
        glass: new THREE.MeshPhysicalMaterial({ color: '#7fb0ff', transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false, envMapIntensity: 0.3, specularIntensity: 0.4 }),
        core: new THREE.MeshStandardMaterial({ color: '#05071a', emissive: TONES.blue.clone(), emissiveIntensity: 0.5, metalness: 0.8, roughness: 0.4, envMapIntensity: 0.25, transparent: true }),
        edge: new THREE.LineBasicMaterial({ color: glowColor(COLORS.world.algo, 1.2), transparent: true, opacity: 0.85, toneMapped: false }),
        token: new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 2.4), transparent: true, toneMapped: false }),
      })),
    []
  );
  const geo = useMemo(
    () => ({
      edges: new THREE.EdgesGeometry(new THREE.BoxGeometry(PLATE[0], PLATE[1], PLATE[2])),
      core: new THREE.BoxGeometry(PLATE[0] - 0.3, 0.07, PLATE[2] - 0.28),
      token: new THREE.SphereGeometry(0.1, 20, 14),
      halo: new THREE.TorusGeometry(0.17, 0.018, 8, 32),
      ring: new THREE.RingGeometry(1.9, 2.05, 64),
    }),
    []
  );
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 1.8), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), []);
  useEffect(
    () => () => {
      mats.forEach((m) => Object.values(m).forEach((x) => x.dispose()));
      Object.values(geo).forEach((g) => g.dispose());
      ringMat.dispose();
    },
    [mats, geo, ringMat]
  );
  const groups = useRef<(THREE.Group | null)[]>([]);
  const tokens = useRef<(THREE.Group | null)[]>([]);
  const head = useRef<THREE.Group>(null);
  const stops = useMemo(() => {
    const cells: CellSpec[] = [];
    for (let d = 0; d < MAX_SLOTS; d++) {
      for (const sign of [-1, 1]) {
        cells.push({ position: [sign * 1.64, slabY(d), -0.85], scale: [0.35, 0.14, 0.43], color: COLORS.ink3 });
        cells.push({ position: [sign * 1.64, slabY(d), -0.62], scale: [0.18, 0.04, 0.05], color: COLORS.ink });
      }
    }
    return cells;
  }, []);
  const light = useRef<THREE.PointLight>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringT = useRef(-1);

  const push = (d: number) => {
    const s = slots.current[d];
    Object.assign(s, motionReduced() ? { on: true, off: 0, vel: 0, fade: 1, pop: -1 } : { on: true, off: 1.1, vel: 0, fade: 0, pop: -1 });
  };
  const pop = (d: number, token: boolean) => {
    const s = slots.current[d];
    s.on = false;
    if (motionReduced()) {
      Object.assign(s, { fade: 0, pop: -1, tok: -1 });
      if (token && d > 0) slots.current[d - 1].flash = 1;
      return;
    }
    Object.assign(s, { pop: 0, hold: token ? POP_HOLD : 0, tok: token && d > 0 ? 0 : -1, landed: false });
  };
  const snap = (n: number) => slots.current.forEach((s, d) => Object.assign(s, newSlot(d < n)));

  /* ---- the pass show: the factorial tower builds up and unwinds once more ---- */
  const showT = useRef(-1);
  const [showing, setShowing] = useState(false);
  const live = useRef({ frames: frames.length, top });
  live.current = { frames: frames.length, top };
  const wasPassed = useRef(passed);
  useEffect(() => {
    if (passed && !wasPassed.current && !motionReduced()) {
      showT.current = 0;
      snap(0);
      push(0);
      setShowing(true);
    }
    wasPassed.current = passed;
  }, [passed]);

  /* ---- turn replay steps into pushes and pops ---- */
  const prev = useRef<{ program: string; cursor: number } | null>(null);
  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { program: state.program, cursor };
    if (showT.current >= 0) return;
    if (!p || p.program !== state.program || cursor < p.cursor || cursor - p.cursor > 4) {
      snap(frames.length);
      return;
    }
    for (let i = p.cursor; i < cursor; i += 1) {
      const e = trace.events[i];
      if (e.kind === 'call') push(e.depth);
      else if (e.kind === 'return') pop(e.depth, e.value !== null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.program, cursor]);

  /* ---- camera follows the top of the stack ---- */
  const cam = useFollowCam(A04_CAMERA, phase);
  const camKey = useRef({ program: state.program, height: frames.length });
  useEffect(() => {
    const k = camKey.current;
    camKey.current = { program: state.program, height: frames.length };
    if (k.program !== state.program || (frames.length === 0 && k.height > 0)) cam.home();
    else if (frames.length !== k.height && frames.length > 0) cam.follow([TOWER_X, slabY(top) + 0.4, 0], 0.55, 0.88 + 0.035 * top);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.program, frames.length]);

  const boost = quality === 'low' ? 1.8 : 1; // no bloom on low: let the plates' data colour carry
  useFrame((_, dt) => {
    const reduced = motionReduced();
    if (showT.current >= 0 && (reduced || !passed)) {
      showT.current = -1;
      snap(live.current.frames);
      setShowing(false);
    }
    if (showT.current >= 0) {
      const t0 = showT.current;
      const t1 = (showT.current += Math.min(dt, 0.1));
      for (let i = 0; i < SHOW_N; i += 1) {
        const at = i * SHOW_PUSH;
        if (t0 < at && t1 >= at) push(i);
        const out = SHOW_UNWIND + (SHOW_N - 1 - i) * SHOW_POP;
        if (t0 < out && t1 >= out) pop(i, i > 0);
      }
      if (t0 < SHOW_UNWIND + SHOW_N * SHOW_POP && t1 >= SHOW_UNWIND + SHOW_N * SHOW_POP) ringT.current = 0;
      if (t1 >= SHOW_END) {
        showT.current = -1;
        snap(live.current.frames);
        setShowing(false);
      }
    }
    const inShow = showT.current >= 0;
    let topY = slabY(Math.max(0, live.current.top));
    slots.current.forEach((s, d) => {
      const g = groups.current[d];
      const m = mats[d];
      let lift = 0;
      if (s.on) {
        s.fade = Math.min(1, s.fade + dt * 7);
        if (reduced) s.off = s.vel = 0;
        else [s.off, s.vel] = springStep(s.off, s.vel, dt);
      } else if (s.pop >= 0) {
        s.pop += dt;
        const u = Math.max(0, s.pop - s.hold);
        lift = u * 1.2 + u * u * 3;
        s.fade = Math.max(0, 1 - u / 0.42);
        if (s.fade === 0) s.pop = -1;
      } else s.fade = 0;
      s.flash = Math.max(0, s.flash - dt * 2.4);
      const y = slabY(d) + s.off + lift;
      if (inShow ? s.on : d === live.current.top) topY = y;
      if (g) {
        g.position.y = y;
        g.scale.setScalar(s.fade > 0.002 ? 1 : 1e-4);
      }
      const tone = inShow || (!s.on && s.pop >= 0) ? TONES.green : d === live.current.top ? TONES.gold : TONES.blue;
      // switch hue at once (a blend from gold to blue passes through grey); the flash carries the change
      m.core.emissive.copy(tone);
      m.edge.color.copy(m.core.emissive).multiplyScalar(1.1 + s.flash * 2);
      const active = d === live.current.top && s.on && !inShow;
      m.core.emissiveIntensity = ((active ? 1.05 : 0.38) + s.flash * 1.3) * boost;
      m.core.opacity = s.fade;
      m.glass.opacity = 0.3 * s.fade + s.flash * 0.1;
      m.edge.opacity = 0.9 * s.fade;

      // the return token: falls from this plate onto the caller's
      const tk = tokens.current[d];
      if (!tk) return;
      if (s.tok < 0 || d === 0) {
        tk.scale.setScalar(1e-4);
        return;
      }
      s.tok += dt;
      const y0 = slabY(d) + 0.05;
      const y1 = slabY(d - 1) + PLATE[1] / 2 + 0.11;
      let ty = y0 + (y1 - y0) * dropCurve(s.tok, DROP_S);
      if (s.tok >= DROP_S) {
        if (!s.landed) {
          s.landed = true;
          slots.current[d - 1].flash = 1;
        }
        const b = s.tok - DROP_S;
        ty = y1 + Math.max(0, Math.sin(b * 14) * 0.12 * Math.exp(-b * 6));
      }
      const shrink = s.tok > 0.75 ? Math.max(0, 1 - (s.tok - 0.75) / 0.18) : 1;
      tk.position.set(TOKEN_X, ty, TOKEN_Z);
      tk.scale.setScalar(Math.max(1e-4, shrink));
      if (shrink === 0) s.tok = -1;
    });
    if (head.current) {
      const y = head.current.position.y;
      head.current.position.y = reduced ? topY : y + (topY - y) * dampK(14, dt);
    }
    if (light.current) {
      light.current.position.y += (topY + 0.6 - light.current.position.y) * dampK(8, dt);
      const want = live.current.frames > 0 || inShow ? 6 : 0;
      light.current.intensity += (want - light.current.intensity) * dampK(6, dt);
    }
    if (ring.current) {
      if (ringT.current >= 0) ringT.current += dt;
      const r = ringT.current;
      const k = r < 0 ? 0 : Math.max(0, 1 - r / 1.6);
      ringMat.opacity = k * 0.9;
      ring.current.scale.setScalar(1 + (r < 0 ? 0 : Math.min(1, r) * 0.5));
      if (r > 1.6) ringT.current = -1;
    }
  });

  const step = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5 || !canStep) return;
    const next = beats(state.program).find((c) => c > cursor) ?? 0;
    sfx('tick', { pitch: next === 0 ? 0.8 : 1 + Math.min(frames.length, 6) / 12, gain: 0.5 });
    dispatch({ type: 'cursor', cursor: next });
  };
  const hover = (on: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (!canStep) return;
    e.stopPropagation();
    document.body.style.cursor = on ? 'pointer' : '';
  };
  useEffect(() => () => void (document.body.style.cursor = ''), []);

  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      {/* Twin rails with a physical stack pointer at the active frame. */}
      <group position={[TOWER_X, 0, 0]}>
        <InstancedCells cells={stops} size={1} emissive={0.25} />
        {[-1, 1].map((sign) => (
          <mesh key={sign} position={[sign * 1.64, slabY(MAX_SLOTS) / 2, -0.84]}>
            <cylinderGeometry args={[0.085, 0.085, slabY(MAX_SLOTS), quality === 'high' ? 24 : 10]} />
            <meshStandardMaterial color={COLORS.ink} roughness={0.26} metalness={0.84} />
          </mesh>
        ))}
        <group ref={head} position={[0, slabY(0), 0]} visible={frames.length > 0 || showing}>
          <mesh position={[0, 0, -1.15]}>
            <boxGeometry args={[3.68, 0.26, 0.19]} />
            <meshStandardMaterial color={COLORS.ink2} metalness={0.8} roughness={0.32} />
          </mesh>
          {[-1, 1].map((sign) => (
            <mesh key={sign} position={[1.7 * sign, 0, -0.38]}>
              <boxGeometry args={[0.32, 0.21, 1.65]} />
              <meshStandardMaterial color={COLORS.gold} emissive={COLORS.gold} emissiveIntensity={0.33} metalness={0.68} roughness={0.23} />
            </mesh>
          ))}
        </group>
      </group>
      {/* base plate of the stack: click it (or any plate) to step the replay */}
      <ChipBlock position={[TOWER_X, 0.04, 0]} size={[PLATE[0] + 0.5, 0.08, PLATE[2] + 0.4]} color={COLORS.world.algo} glow={0.15} onClick={canStep ? step : undefined} />
      <mesh ref={ring} geometry={geo.ring} material={ringMat} position={[TOWER_X, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <Label position={[TOWER_X, -0.18, PLATE[2] / 2 + 0.5]} size="sm" tone="dim">
        调用栈{canStep ? <span className="faint">　点塔走一步</span> : null}
      </Label>

      {slots.current.map((_, d) => {
        const f = frames[d];
        const active = d === top;
        const label = showing ? null : f ? (
          <Label position={[0, 0.02, PLATE[2] / 2 + 0.05]} size="md" tone={active ? 'gold' : 'default'}>
            <span className="mono">
              {f.proc}({param} = {f.arg})
            </span>
            {active ? null : <span className="faint">　等上面做完</span>}
          </Label>
        ) : null;
        return (
          <group key={d}>
            <group
              ref={(g) => {
                groups.current[d] = g;
              }}
              position={[TOWER_X, slabY(d), 0]}
            >
              <RoundedBox args={[PLATE[0], PLATE[1], PLATE[2]]} radius={0.07} smoothness={3} material={mats[d].glass} onClick={step} onPointerOver={hover(true)} onPointerOut={hover(false)} />
              <mesh geometry={geo.core} material={mats[d].core} />
              <lineSegments geometry={geo.edges} material={mats[d].edge} />
              {label}
            </group>
            <group
              ref={(g) => {
                tokens.current[d] = g;
              }}
              position={[TOKEN_X, slabY(d), TOKEN_Z]}
              scale={1e-4}
            >
              <mesh geometry={geo.token} material={mats[d].token} />
              <mesh geometry={geo.halo} material={mats[d].token} rotation={[Math.PI / 2, 0, 0]} />
              {!showing && popped && popped.depth === d && popped.value !== null && d > 0 ? (
                <Label position={[0.34, 0.06, 0]} size="sm" tone="gold">
                  <span className="mono">{popped.value}</span>
                </Label>
              ) : null}
            </group>
          </group>
        );
      })}

      {/* what the last return did, beside the tower (the token carries the value down) */}
      {!showing && popped && (popped.value === null || popped.depth === 0) ? (
        <Label position={[TOWER_X - PLATE[0] / 2 - 0.55, slabY(popped.depth) + 0.3, 0.4]} size="sm" tone="green">
          {popped.value === null ? '做完，弹出' : `返回 ${popped.value}`}
        </Label>
      ) : null}

      {/* output tape */}
      <ChipBlock position={[TAPE_X0 + ((Math.max(total, 4) - 1) * SLOT) / 2, TAPE_Y - 0.08, TAPE_Z]} size={[Math.max(total, 4) * SLOT + 0.3, 0.1, 0.7]} color={COLORS.oxide2} />
      <Label position={[TAPE_X0 - 0.75, TAPE_Y + 0.15, TAPE_Z]} size="sm" tone="dim">
        输出
      </Label>
      {Array.from({ length: Math.max(total, 4) }, (_, k) => {
        const p = prints[k];
        return (
          <group key={k}>
            <ChipBlock position={tapeSlot(k)} size={[0.48, 0.36, 0.48]} color={p ? COLORS.cyan : COLORS.bit0} glow={p && k === prints.length - 1 && ev?.kind === 'print' ? 1 : p ? 0.35 : 0} opacity={p ? 1 : 0.5} />
            {p && p.kind === 'print' ? (
              <Label position={[tapeSlot(k)[0], tapeSlot(k)[1] + 0.02, TAPE_Z + 0.3]} size="md" tone="cyan">
                <span className="mono">{p.value}</span>
              </Label>
            ) : null}
          </group>
        );
      })}
      {ev?.kind === 'print' ? (
        <group>
          <Packet from={[TOWER_X + 1.2, slabY(ev.depth), 0.5]} to={tapeSlot(prints.length - 1)} trigger={cursor} color={COLORS.cyan} arc={0.8} duration={0.55} />
          <GlowLine points={[[TOWER_X + PLATE[0] / 2, slabY(ev.depth), 0], [tapeSlot(prints.length - 1)[0], tapeSlot(prints.length - 1)[1], TAPE_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.35} dashed />
        </group>
      ) : null}

      <Label position={[TOWER_X, slabY(showing ? SHOW_N : Math.max(frames.length, 1)) + 0.55, 0]} size="lg" tone={finished || showing ? 'green' : 'default'}>
        {showing
          ? '压栈一层层长高，返回值一层层落回'
          : !unlocked
            ? `先预测 ${program.title} 的结果，再看它运行`
            : cursor === 0
              ? `${program.title}(${program.arg}) 准备开始`
              : finished
                ? trace.result.value !== null
                  ? `结果 ${trace.result.value}，栈已清空`
                  : '运行结束，栈已清空'
                : `栈高 ${frames.length} 层`}
      </Label>
      {quality === 'high' ? <pointLight ref={light} position={[TOWER_X, slabY(Math.max(0, top)) + 0.6, 1.2]} intensity={frames.length > 0 ? 6 : 0} distance={4} color={COLORS.gold} /> : null}
    </group>
  );
}
