import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, GlowLine, glowColor, InstancedCells, Label, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { sfx } from '../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { bubblesInEx, PIPE_STAGES, stageAt, type PipelineResult, type PipeStage } from '../engine/pipeline.ts';
import { r07Schedule, type R07Action, type R07State } from '../levels/r07Runtime.ts';
import { usePassClock } from './fx.tsx';
import { bubbleStations, damp, lineSlots, type LineSlot } from './sceneMath.ts';

/*
 * Front: the five stages as stations on an assembly line. Each instruction is a slider that glides
 * from station to station on every clock; a hazard holds it in place (coral), and a bubble is an
 * empty glowing gap travelling down EX → MEM → WB. The clock lever at the left end advances it.
 *
 * Behind: the stage × clock record. Every clock cycle is one row, cycle 1 at the front and later
 * cycles further back. Each instruction keeps its colour, so it walks one lane to the right per
 * row — a diagonal. Stalls show the instruction held in place (coral tint), empty EX/MEM/WB slots
 * are hollow bubbles, and forwarding paths are gold arcs between rows.
 */

const DX = 1.5;
const DZ = 0.72;
const laneX = (s: number) => (s - 2) * DX;
const rowZ = (c: number) => 0.1 - (c - 1) * DZ;
const STAGE_INDEX: Record<PipeStage, number> = { IF: 0, ID: 1, EX: 2, MEM: 3, WB: 4 };
const STAGE_NAMES = ['取指', '译码', '执行', '访存', '写回'];
const LINE_Z = 1.75;
const BYPASS: V3[] = [[laneX(3), 1.23, LINE_Z], [laneX(3), 1.6, LINE_Z], [laneX(2), 1.6, LINE_Z], [laneX(2), 1.23, LINE_Z]];
const BELT_Y = 0.12;
const SLIDER_Y = BELT_Y + 0.24;

export const INSTR_COLORS = [COLORS.cyan, COLORS.violet, COLORS.gold, COLORS.green, COLORS.world.cpu, COLORS.world.algo, COLORS.world.ai, COLORS.world.theory];
export const instrColor = (i: number) => INSTR_COLORS[i % INSTR_COLORS.length];

/** x of a slider for a line slot; not-yet-fetched wait at the entrance, retired leave at the exit. */
function slotX(slot: LineSlot): number {
  if (slot.station < 0) return laneX(-0.75);
  if (slot.station > 4) return laneX(4.8);
  return laneX(slot.station) - slot.queue * 0.42;
}

/* ---------------- belt with chevrons that advance one station per clock ---------------- */

const CHEVRONS = 28;
const BELT_X0 = laneX(-1.1);
const BELT_LEN = laneX(5.05) - BELT_X0;

function Belt({ cycle }: { cycle: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const offset = useRef(0);
  const target = useRef(0);
  const prev = useRef(cycle);
  useEffect(() => {
    const d = cycle - prev.current;
    prev.current = cycle;
    if (d !== 0) target.current += DX * Math.min(3, Math.abs(d));
  }, [cycle]);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    offset.current = stageBridge.motionReduced() ? target.current : damp(offset.current, target.current, 7, dt);
    const gap = BELT_LEN / CHEVRONS;
    for (let i = 0; i < CHEVRONS; i += 1) {
      const u = (((i * gap + offset.current) % BELT_LEN) + BELT_LEN) % BELT_LEN;
      tmp.position.set(BELT_X0 + u, BELT_Y + 0.071, LINE_Z);
      const edge = Math.min(u, BELT_LEN - u);
      tmp.scale.set(1, 1, Math.min(1, edge / 0.4));
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh position={[(BELT_X0 + BELT_X0 + BELT_LEN) / 2, BELT_Y, LINE_Z]}>
        <boxGeometry args={[BELT_LEN + 0.2, 0.14, 0.86]} />
        <meshPhysicalMaterial color="#10132e" metalness={0.5} roughness={0.38} clearcoat={1} clearcoatRoughness={0.2} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, CHEVRONS]} frustumCulled={false}>
        <boxGeometry args={[0.04, 0.005, 0.7]} />
        <meshBasicMaterial color={glowColor(COLORS.world.cpu, 0.5)} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/* ---------------- stations ---------------- */

function Station({ s, color, level, stalled, passT }: { s: number; color: string; level: number; stalled: boolean; passT: RefObject<number> }) {
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  const clamp = useRef<THREE.Group>(null);
  const tint = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    const m = lamp.current;
    if (!m) return;
    if (clamp.current) {
      const height = stalled ? 0.6 : 0.96;
      clamp.current.position.y = stageBridge.motionReduced() ? height : damp(clamp.current.position.y, height, 19, dt);
    }
    tint.set(color);
    m.emissive.lerp(tint, 1 - Math.exp(-10 * dt));
    let goal = level;
    const t = passT.current;
    if (t >= 0 && !stageBridge.motionReduced()) {
      // pass show: a green wave runs down the line twice
      const w = Math.max(0, 1 - Math.abs(((t * 2.2) % 3.2) - 0.3 - s * 0.45) * 2.2);
      if (t < 3.2) {
        m.emissive.lerp(tint.set(COLORS.green), w);
        goal = Math.max(goal, 3.2 * w);
      }
    }
    m.emissiveIntensity = damp(m.emissiveIntensity, goal, 9, dt);
  });
  const x = laneX(s);
  return (
    <group position={[x, 0, LINE_Z]}>
      <group ref={clamp} position={[0, 0.96, 0]}>
        {[-0.47, 0.47].map((side) => (
          <mesh key={side} position={[side, 0.24, 0.13]}>
            <cylinderGeometry args={[0.057, 0.057, 0.54, 12]} />
            <meshStandardMaterial metalness={0.88} roughness={0.24} color={COLORS.ink} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.13]}>
          <boxGeometry args={[1.15, 0.09, 0.24]} />
          <meshStandardMaterial metalness={0.78} roughness={0.28} color={COLORS.ink2} emissive={color} emissiveIntensity={stalled ? 0.75 : 0.04} />
        </mesh>
      </group>
      {[-0.66, 0.66].map((dx) => (
        <mesh key={dx} position={[dx, 0.55, 0]}>
          <boxGeometry args={[0.09, 1.1, 0.09]} />
          <meshPhysicalMaterial color="#232a5c" metalness={0.8} roughness={0.25} clearcoat={1} />
        </mesh>
      ))}
      <mesh position={[0, 1.12, 0]}>
        <boxGeometry args={[1.42, 0.12, 0.2]} />
        <meshPhysicalMaterial color="#232a5c" metalness={0.8} roughness={0.25} clearcoat={1} />
      </mesh>
      <mesh position={[0, 1.04, 0]}>
        <boxGeometry args={[1.1, 0.05, 0.12]} />
        <meshStandardMaterial ref={lamp} color="#0b0d22" toneMapped={false} />
      </mesh>
      <Label position={[0, 0.02, 0.78]} tone={s === 2 ? 'accent' : 'default'} size="sm">
        {`${PIPE_STAGES[s]} ${STAGE_NAMES[s]}`}
      </Label>
    </group>
  );
}

/* ---------------- sliders ---------------- */

function Slider({ i, slot, text, passT }: { i: number; slot: LineSlot; text: string; passT: RefObject<number> }) {
  const g = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const base = instrColor(i);
  const colors = useMemo(() => ({ base: new THREE.Color(base), stall: new THREE.Color(COLORS.coral) }), [base]);
  const shown = useRef(0);
  const sz = useRef(1);
  const placed = useRef(false);
  const inFlight = slot.station >= 0 && slot.station <= 4;
  const tx = slotX(slot);
  const size = slot.queue > 0 ? 0.62 : 1;
  useFrame((state, dt) => {
    const grp = g.current;
    const m = mat.current;
    if (!grp || !m) return;
    const reduced = stageBridge.motionReduced();
    if (!placed.current || reduced) {
      grp.position.x = tx;
      placed.current = true;
    } else grp.position.x = damp(grp.position.x, tx, 8, dt);
    // a held instruction trembles slightly, as if pushing against the stall
    const shake = slot.stalled && !reduced ? Math.sin(state.clock.elapsedTime * 22) * 0.012 : 0;
    grp.position.z = LINE_Z + shake;
    shown.current = reduced ? (inFlight ? 1 : 0) : damp(shown.current, inFlight ? 1 : 0, 10, dt);
    sz.current = reduced ? size : damp(sz.current, size, 10, dt);
    const s = Math.max(0.0001, shown.current * sz.current);
    grp.scale.set(s, s, s);
    const pulse = slot.stalled && !reduced ? 0.6 + 0.4 * Math.sin(state.clock.elapsedTime * 5) : 0;
    m.emissive.copy(colors.base).lerp(colors.stall, slot.stalled ? 0.75 : 0);
    const t = passT.current;
    m.emissiveIntensity = (slot.stalled ? 0.5 + pulse * 0.6 : 0.42) + (t >= 0 && t < 2 ? (1 - t / 2) * 0.8 : 0);
  });
  return (
    <group ref={g} position={[slotX(slot), SLIDER_Y, LINE_Z]}>
      <mesh>
        <boxGeometry args={[1.05, 0.32, 0.6]} />
        <meshPhysicalMaterial ref={mat} color="#1a1f48" emissive={base} emissiveIntensity={0.42} metalness={0.55} roughness={0.28} clearcoat={1} clearcoatRoughness={0.12} />
      </mesh>
      {inFlight && slot.queue === 0 ? (
        <Label position={[0, 0.5, 0]} tone={slot.stalled ? 'coral' : 'default'} size="sm">
          {`${slot.stalled ? '等 ' : ''}${text}`}
        </Label>
      ) : null}
    </group>
  );
}

/* ---------------- bubbles: empty glowing gaps on the belt ---------------- */

function BubbleGap({ s, on }: { s: number; on: boolean }) {
  const fill = useRef<THREE.MeshBasicMaterial>(null);
  const line = useRef<THREE.LineBasicMaterial>(null);
  const level = useRef(0);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.05, 0.32, 0.6)), []);
  useEffect(() => () => edges.dispose(), [edges]);
  useFrame((state, dt) => {
    const reduced = stageBridge.motionReduced();
    level.current = reduced ? (on ? 1 : 0) : damp(level.current, on ? 1 : 0, 8, dt);
    const breathe = reduced ? 1 : 0.75 + 0.25 * Math.sin(state.clock.elapsedTime * 3.2 + s);
    if (fill.current) fill.current.opacity = 0.22 * level.current * breathe;
    if (line.current) line.current.opacity = 0.9 * level.current;
  });
  return (
    <group position={[laneX(s), SLIDER_Y, LINE_Z]}>
      <mesh>
        <boxGeometry args={[1.0, 0.28, 0.56]} />
        <meshBasicMaterial ref={fill} color={glowColor(COLORS.coral, 1.4)} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial ref={line} color={glowColor(COLORS.coral, 2)} transparent opacity={0} toneMapped={false} />
      </lineSegments>
      {on ? (
        <Label position={[0, 0.5, 0]} tone="coral" size="sm">
          气泡
        </Label>
      ) : null}
    </group>
  );
}

/* ---------------- pass show: a light sweep down the clock rows ---------------- */

function PassSweep({ total, passT }: { total: number; passT: RefObject<number> }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const m = ref.current;
    const mm = mat.current;
    if (!m || !mm) return;
    const t = passT.current;
    const dur = 2.2;
    if (t < 0 || t > dur || stageBridge.motionReduced()) {
      mm.opacity = 0;
      return;
    }
    const u = t / dur;
    m.position.z = rowZ(1) + (rowZ(total) - rowZ(1)) * u;
    mm.opacity = 0.55 * Math.sin(u * Math.PI);
  });
  return (
    <mesh ref={ref} position={[0, 0.5, rowZ(1)]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[5 * DX + 0.6, DZ * 1.6]} />
      <meshBasicMaterial ref={mat} color={glowColor(COLORS.green, 1.6)} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>
  );
}

function stationLamp(slots: readonly LineSlot[], bubbles: readonly number[], s: number): { color: string; level: number } {
  const i = slots.findIndex((x) => x.station === s);
  if (i >= 0) return slots[i].stalled ? { color: COLORS.coral, level: 1.6 } : { color: instrColor(i), level: 2.2 };
  if (bubbles.includes(s)) return { color: COLORS.coral, level: 0.9 };
  return { color: COLORS.world.cpu, level: 0.15 };
}

function useGrid(sched: PipelineResult, now: number, total: number) {
  return useMemo(() => {
    const out: CellSpec[] = [];
    const holes: { c: number; s: number }[] = [];
    for (let c = 1; c <= total; c += 1) {
      sched.rows.forEach((row, i) => {
        const st = stageAt(row, c);
        if (!st) return;
        // A stalled instruction sits in ID; one waiting behind it sits in IF.
        const s = st === 'stall' ? (c < row.idStart ? 0 : 1) : STAGE_INDEX[st];
        const past = c <= now;
        const base = instrColor(i);
        const col = st === 'stall' ? lerpColor(base, COLORS.coral, 0.65) : base;
        out.push({
          position: [laneX(s), past ? 0.32 : 0.06, rowZ(c)],
          scale: past ? [1.15, c === now ? 0.72 : 0.5, 0.56] : [1.15, 0.08, 0.56],
          color: past ? col : lerpColor(col, COLORS.oxide, 0.72),
        });
      });
    }
    // Bubbles: a cycle with nothing in EX, which then flows on through MEM and WB.
    for (const c of bubblesInEx(sched)) for (const s of [2, 3, 4]) holes.push({ c: c + s - 2, s });
    return { cells: out, bubbles: holes };
  }, [sched, now, total]);
}

export function PipelineScene({ state, dispatch, phase, autoPlaying, grade }: LevelViewProps<R07State, R07Action>) {
  const sched = useMemo(() => r07Schedule(state), [state.order, state.forwarding]);
  const now = state.cycle;
  const total = sched.totalCycles;
  const { cells, bubbles } = useGrid(sched, now, total);
  const slots = useMemo(() => lineSlots(sched, now), [sched, now]);
  const gaps = useMemo(() => bubbleStations(sched, now), [sched, now]);
  const passT = usePassClock(phase === 'result' && Boolean(grade?.passed));
  const canClock = phase === 'play' && !autoPlaying;

  const arcs = useMemo(() => {
    const list: { from: V3; to: V3; color: string; dashed: boolean; done: boolean }[] = [];
    sched.rows.forEach((row) => {
      for (const h of row.hazards) {
        const prod = sched.rows[h.producer];
        if (h.via === 'forward-ex') list.push({ from: [laneX(2), 0.75, rowZ(prod.ex)], to: [laneX(2), 0.75, rowZ(row.ex)], color: COLORS.gold, dashed: false, done: row.ex <= now });
        else if (h.via === 'forward-mem') list.push({ from: [laneX(3), 0.75, rowZ(prod.mem)], to: [laneX(2), 0.75, rowZ(row.ex)], color: COLORS.gold, dashed: false, done: row.ex <= now });
        else if (h.stalls > 0) list.push({ from: [laneX(4), 0.75, rowZ(prod.wb)], to: [laneX(1), 0.75, rowZ(row.id)], color: COLORS.coral, dashed: true, done: row.id <= now });
      }
    });
    return list;
  }, [sched, now]);

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.cpu} />
      {/* stage × clock record */}
      {PIPE_STAGES.map((st, s) => (
        <ChipBlock key={st} position={[laneX(s), 0.01, (rowZ(1) + rowZ(total)) / 2]} size={[1.32, 0.02, (total - 1) * DZ + 1]} color={COLORS.oxide2} glow={0.04} />
      ))}
      <InstancedCells cells={cells} size={1} emissive={0.55} />
      {bubbles.map((b) => (
        <ChipBlock key={`${b.c}-${b.s}`} position={[laneX(b.s), 0.3, rowZ(b.c)]} size={[1.0, 0.42, 0.5]} color={COLORS.coral} glow={b.c <= now ? 0.5 : 0.1} opacity={b.c <= now ? 0.18 : 0.06} />
      ))}
      {arcs.map((a, k) => {
        // Quadratic arc lifted above the blocks, bowed sideways so same-lane arcs stay visible.
        const ctrl: V3 = [(a.from[0] + a.to[0]) / 2 + 0.55, 2.1, (a.from[2] + a.to[2]) / 2];
        const pts: V3[] = Array.from({ length: 13 }, (_, j) => {
          const t = j / 12;
          const u = 1 - t;
          return [u * u * a.from[0] + 2 * u * t * ctrl[0] + t * t * a.to[0], u * u * a.from[1] + 2 * u * t * ctrl[1] + t * t * a.to[1], u * u * a.from[2] + 2 * u * t * ctrl[2] + t * t * a.to[2]];
        });
        return <GlowLine key={k} points={pts} color={a.color} width={a.done ? 3 : 1.4} dashed={a.dashed} opacity={a.done ? 1 : 0.35} />;
      })}
      {now >= 1 ? (
        <>
          <ChipBlock position={[0, 0.02, rowZ(now)]} size={[5 * DX + 0.4, 0.03, DZ]} color={COLORS.gold} glow={0.6} opacity={0.35} />
          <Label position={[laneX(-0.85), 0.3, rowZ(now)]} tone="gold" size="sm">
            {`第 ${now} 拍`}
          </Label>
        </>
      ) : null}
      <Label position={[laneX(4.9), 0.3, rowZ(total)]} tone="dim" size="sm">
        {`共 ${total} 拍`}
      </Label>
      <PassSweep total={total} passT={passT} />

      {/* assembly line */}
      <Belt cycle={now} />
      {[-1, 1].map((side) => (
        <mesh key={side} position={[BELT_X0 + BELT_LEN / 2, BELT_Y + 0.03, LINE_Z + side * 0.45]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.052, 0.052, BELT_LEN, 12]} />
          <meshStandardMaterial color={COLORS.ink2} metalness={0.9} roughness={0.23} />
        </mesh>
      ))}
      <FlowPath points={BYPASS}
        color={COLORS.gold} active={state.forwarding && sched.rows.some((row) => row.ex === now && row.hazards.some((h) => h.via === 'forward-mem'))} radius={0.04} packets={2} />
      {PIPE_STAGES.map((st, s) => {
        const lamp = stationLamp(slots, gaps, s);
        return <Station key={st} s={s} color={lamp.color} level={lamp.level} stalled={slots.some((slot) => slot.station === s && slot.stalled)} passT={passT} />;
      })}
      {sched.rows.map((row, i) => (
        <Slider key={i} i={i} slot={slots[i]} text={row.instr.text.split(',')[0].trim()} passT={passT} />
      ))}
      {[2, 3, 4].map((s) => (
        <BubbleGap key={s} s={s} on={gaps.includes(s)} />
      ))}
      <ChipBlock
        position={[laneX(-0.98), 0.3, LINE_Z]}
        size={[0.62, 0.6, 0.7]}
        color={COLORS.gold}
        glow={canClock ? 0.55 : 0.15}
        onClick={
          canClock
            ? (e) => {
                e.stopPropagation();
                sfx('tick', { gain: 0.5 });
                dispatch({ type: 'clock' });
              }
            : undefined
        }
      />
      <Label position={[laneX(-0.98), 0.02, LINE_Z + 0.78]} tone={canClock ? 'gold' : 'dim'} size="sm">
        {now >= total ? '时钟 ↺' : '时钟 ▶'}
      </Label>
    </group>
  );
}
