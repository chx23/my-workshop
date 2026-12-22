import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { codeFont, Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { stageAt, type PipelineResult } from '../../engine/pipeline.ts';
import { beltPlace, chartWindow, forwardsAt, STAGE_NAMES, TRAY_TINTS, trayText, waitingFor } from '../../levels/beltView.ts';
import { beltSchedule, ownRun, R07_BUDGET, R07_DATA, R07_IDENTITY, r07Output, r07Schedule, type OwnProgram, type R07Action, type R07State } from '../../levels/r07Runtime.ts';
import { bubbleStations, lineSlots, type LineSlot } from '../sceneMath.ts';
import { DESK_TILT, deskPoint, FACE_Z, OnDesk, PRINT } from '../hall/Hall.tsx';
import { AMBER, Couriers, FLAT, GREEN, Key, RED, useReplay, type Trip } from '../hall/parts.tsx';
import { LampScreen } from '../word/LampScreen.tsx';

/** Place two of the drawing chapter: instructions ride trays through five bays. Order the trays, plug in the wire. */

const BAY_Y = 7.92;
const bayX = (s: number) => -6.55 + s * 2.36;
const SLOT0 = -6.98;
const SLOT = 1.43;
const BELT_Z = -1.36;
const TRAY: V3 = [1.34, 0.9, 0.1];
/** Last place on the belt that is still in the room. */
const BELT_SLOTS = 9;
const slotX = (i: number) => SLOT0 + i * SLOT;
const FLAT_TILT = DESK_TILT - Math.PI / 2;

interface TrayGoal {
  readonly pos: V3;
  readonly tilt: number;
  readonly scale: number;
}

function goalOf(spot: LineSlot, slot: number, lifted: boolean): TrayGoal {
  if (spot.station < 0 && slot > BELT_SLOTS) return { pos: deskPoint(slotX(BELT_SLOTS + 1), BELT_Z, 0.2), tilt: FLAT_TILT, scale: 0 };
  if (spot.station < 0) return { pos: deskPoint(slotX(slot), BELT_Z, lifted ? 0.5 : 0.2), tilt: FLAT_TILT, scale: 1 };
  if (spot.station < 5) {
    // instructions already fetched queue up behind the first, each showing its upper edge
    const k = Math.min(3, spot.queue);
    return { pos: [bayX(spot.station) + k * 0.06, BAY_Y - 0.3 + k * 0.11, FACE_Z + 0.42 - k * 0.12], tilt: 0, scale: 1.2 - k * 0.04 };
  }
  return { pos: [bayX(5) + 0.4, BAY_Y - 0.16, FACE_Z - 0.2], tilt: 0, scale: 0.4 };
}

function Tray({ index, text, goal, stalled, fast, held, hot, handlers, onPointerDown }: { index: number; text: string; goal: TrayGoal; stalled: boolean; fast: boolean; held: { current: number | null }; hot: boolean; handlers: object; onPointerDown?: (e: ThreeEvent<PointerEvent>) => void }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef({ first: true, age: 0 });
  useFrame((_, dt) => {
    const g = ref.current!;
    const k = t.current.first || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(held.current !== null || fast ? 26 : 9) * Math.min(dt, 0.05));
    t.current.first = false;
    t.current.age += dt;
    const x = held.current ?? goal.pos[0];
    const far = fast ? 0 : Math.abs(goal.pos[1] - g.position.y);
    g.position.x += (x - g.position.x) * k;
    g.position.y += (goal.pos[1] - g.position.y) * k;
    // out towards the player on the way up, so it never cuts through the desk edge
    g.position.z += (goal.pos[2] + Math.min(0.9, far * 0.5) - g.position.z) * k;
    g.rotation.x += (goal.tilt - g.rotation.x) * k;
    g.rotation.z = stalled && !stageBridge.motionReduced() ? 0.02 * Math.sin(t.current.age * 34) * Math.max(0, 1 - (t.current.age % 1.2) * 2.4) : 0;
    g.scale.setScalar(Math.max(0.001, g.scale.x + (goal.scale - g.scale.x) * k));
    g.visible = g.scale.x > 0.02;
  });
  const [a, b] = trayText(text);
  const size = Math.min(0.29, 1.24 / (Math.max(a.length, b.length) * 0.46));
  return (
    <group ref={ref} {...handlers} onPointerDown={onPointerDown} userData={{ tray: index }}>
      <Block mat="steel" size={[TRAY[0], TRAY[1], 0.08]} bevel={0.03} />
      <Block mat="enamel" tint={stalled ? '#e0705c' : hot ? '#fff0c8' : TRAY_TINTS[index % TRAY_TINTS.length]} size={[TRAY[0] - 0.1, TRAY[1] - 0.1, 0.1]} position={[0, 0, 0.03]} bevel={0.04} cast={false} />
      <Engraving text={a} mono height={size} weight={700} color="#1b1206" position={[0, b ? 0.17 : 0, 0.085]} />
      {b ? <Engraving text={b} mono height={size} weight={600} color="#1b1206" position={[0, -0.17, 0.085]} /> : null}
    </group>
  );
}

function Trays({ state, sched, live, dispatch }: { state: R07State; sched: PipelineResult; live: boolean; dispatch: (a: R07Action) => void }) {
  const n = state.order.length;
  const movable = live && !state.own;
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const x = useRef<number | null>(null);
  const nobody = useRef<number | null>(null);
  const start = useBenchDrag(movable);
  const { handlers } = useHot(movable, 'grab');
  const base = useRef<THREE.Group>(null);
  const rows = sched.rows;
  const slots = useMemo(() => lineSlots(sched, state.cycle), [sched, state.cycle]);
  // a long run shows only what is near the machine
  const from = state.own ? Math.max(0, rows.findIndex((r) => r.wb >= state.cycle - 1)) : 0;
  const shown = rows.slice(from, from + (state.own ? 15 : rows.length));
  const slotFor = (i: number) => {
    if (!drag || i >= n) return i;
    if (i === drag.from) return drag.to;
    if (drag.from < i && i <= drag.to) return i - 1;
    if (drag.to <= i && i < drag.from) return i + 1;
    return i;
  };
  const down = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    if (state.cycle > 0) {
      e.stopPropagation();
      sfx('whoosh', { gain: 0.4 });
      return dispatch({ type: 'cycle', n: 0 });
    }
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, Math.cos(DESK_TILT), Math.sin(DESK_TILT)), e.point);
    const local = (p: THREE.Vector3) => base.current!.worldToLocal(p.clone()).x;
    const grip = local(e.point) - slotX(i);
    let to = i;
    let moved = false;
    start(e, {
      plane,
      move(p) {
        const at = local(p) - grip;
        if (!moved && Math.abs(at - slotX(i)) < 0.15) return;
        moved = true;
        x.current = THREE.MathUtils.clamp(at, slotX(0) - 0.3, slotX(n - 1) + 0.3);
        const next = THREE.MathUtils.clamp(Math.round((x.current - SLOT0) / SLOT), 0, n - 1);
        if (next !== to || !drag) {
          if (next !== to) sfx('tick', { gain: 0.6 });
          to = next;
          setDrag({ from: i, to });
        }
      },
      finish(commit) {
        x.current = null;
        setDrag(null);
        if (!commit) return;
        if (moved) {
          sfx('press');
          setPicked(null);
          return dispatch({ type: 'move', from: i, to });
        }
        // without dragging: press one tray, then the place it should go to
        sfx('pluck', { gain: 0.5 });
        if (picked === null || picked === i) setPicked(picked === i ? null : i);
        else {
          dispatch({ type: 'move', from: picked, to: i });
          setPicked(null);
        }
      },
    });
  };
  return (
    <group ref={base}>
      {shown.map((r, k) => {
        const i = from + k;
        const spot = slots[i];
        const slot = state.cycle === 0 ? slotFor(i) : beltPlace(rows, i, state.cycle);
        const mine = drag?.from === i;
        return (
          <Tray
            key={state.own ? `own${i}` : `q${i < n ? state.order[i] : n}`}
            index={state.own ? i : i < n ? state.order[i] : n}
            text={r.instr.text}
            goal={goalOf(spot, slot, mine || picked === i)}
            stalled={spot.stalled}
            fast={state.playing && state.own !== null}
            held={mine ? x : nobody}
            hot={picked === i}
            handlers={movable && i < n ? handlers : {}}
            onPointerDown={movable && i < n ? down(i) : undefined}
          />
        );
      })}
    </group>
  );
}

const CHART_W = 11.7;
const CHART_H = 2.92;
const NAME_W = 2.45;
const ROWS = 10;
const COLS = 28;
const CELL = (CHART_W - NAME_W) / COLS;
const LETTER = { IF: '取', ID: '译', EX: '算', MEM: '存', WB: '写' } as const;

/** Time runs right, one row for each instruction. Red dots wait; gold lines are values handed back. */
function Chart({ state, sched, live, dispatch }: { state: R07State; sched: PipelineResult; live: boolean; dispatch: (a: R07Action) => void }) {
  const root = useRef<THREE.Group>(null);
  const { handlers } = useHot(live);
  const win = chartWindow(sched.rows, state.cycle, ROWS);
  const rows = sched.rows.slice(win.row, win.row + ROWS);
  return (
    <group ref={root} position={[-1.83, 5.42, FACE_Z + 0.1]}>
      <Block mat="steel" size={[CHART_W + 0.14, CHART_H + 0.14, 0.08]} position={[0, 0, -0.03]} bevel={0.04} />
      <Painting
        width={CHART_W}
        height={CHART_H}
        px={172}
        position={[0, 0, 0.016]}
        lit
        text="取译算存写第拍指令"
        deps={[sched, state.cycle, win.row, win.cycle]}
        draw={(c, w, h) => {
          const k = w / CHART_W;
          const row = h / (ROWS + 1);
          c.fillStyle = '#12191c';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          const cx = (cycle: number) => (NAME_W + (cycle - win.cycle + 0.5) * CELL) * k;
          const cy = (r: number) => (r - win.row + 1.5) * row;
          if (state.cycle >= win.cycle && state.cycle < win.cycle + COLS) {
            c.fillStyle = '#3a4a50';
            c.fillRect(cx(state.cycle) - (CELL / 2) * k, 0, CELL * k, h);
          }
          c.textAlign = 'center';
          c.font = codeFont(row * 0.74, 600);
          for (let i = 0; i < COLS; i += 1) {
            c.fillStyle = win.cycle + i === state.cycle ? '#ffd27a' : '#8f9a96';
            if (win.cycle + i <= sched.totalCycles) c.fillText(String(win.cycle + i), cx(win.cycle + i), row * 0.54);
          }
          rows.forEach((r, i) => {
            const y = (i + 1.5) * row;
            const id = win.row + i;
            const tint = TRAY_TINTS[(state.own ? id : id < state.order.length ? state.order[id] : state.order.length) % TRAY_TINTS.length];
            if (i % 2) {
              c.fillStyle = 'rgba(255,255,255,0.035)';
              c.fillRect(0, y - row / 2, w, row);
            }
            c.textAlign = 'left';
            c.font = codeFont(row * 0.73, 600);
            c.fillStyle = tint;
            c.fillText(trayText(r.instr.text).filter(Boolean).join(' '), 0.08 * k, y + 1, (NAME_W - 0.16) * k);
            c.textAlign = 'center';
            for (let cycle = Math.max(win.cycle, r.fetch); cycle <= Math.min(win.cycle + COLS - 1, r.wb); cycle += 1) {
              const s = stageAt(r, cycle);
              if (s === 'stall') {
                c.fillStyle = '#ff5f4d';
                c.beginPath();
                c.arc(cx(cycle), y, row * 0.2, 0, Math.PI * 2);
                c.fill();
              } else if (s) {
                c.fillStyle = tint;
                c.globalAlpha = cycle <= state.cycle || state.cycle === 0 ? 1 : 0.5;
                c.beginPath();
                c.roundRect(cx(cycle) - CELL * 0.46 * k, y - row * 0.44, CELL * 0.92 * k, row * 0.88, row * 0.16);
                c.fill();
                c.globalAlpha = 1;
                c.fillStyle = '#17110a';
                c.font = uiFont(row * 0.76, 700);
                c.fillText(LETTER[s], cx(cycle), y + 1);
              }
            }
          });
          c.strokeStyle = '#ffd35e';
          c.lineWidth = row * 0.13;
          for (const r of rows)
            for (const z of r.hazards) {
              if (z.via === 'regfile' || z.producer < win.row) continue;
              const p = sched.rows[z.producer];
              const [x0, y0] = [cx(z.via === 'forward-mem' ? p.mem : p.ex) + CELL * 0.4 * k, cy(z.producer)];
              const [x1, y1] = [cx(r.ex) - CELL * 0.4 * k, cy(sched.rows.indexOf(r))];
              c.beginPath();
              c.moveTo(x0, y0);
              c.bezierCurveTo(x0 + CELL * 0.4 * k, y0, x1 - CELL * 0.4 * k, y1, x1, y1);
              c.stroke();
            }
        }}
      />
      <mesh
        visible={false}
        position={[0, 0, 0.05]}
        {...handlers}
        onClick={(e) => {
          e.stopPropagation();
          if (!live || e.delta > 6) return;
          const px = root.current!.worldToLocal(e.point.clone()).x + CHART_W / 2 - NAME_W;
          sfx('tick');
          dispatch({ type: 'cycle', n: px < 0 ? 0 : win.cycle + Math.floor(px / CELL) });
        }}
      >
        <planeGeometry args={[CHART_W, CHART_H]} />
      </mesh>
    </group>
  );
}

const OUT: V3 = [3.85, 0.1, -0.02];
const IN: V3 = [6.35, 0.1, -0.02];
const PARK: V3 = [5.1, 0.1, 0.62];
const BEADS = 42;
const bead = new THREE.SphereGeometry(0.075, 12, 8);

/** The bypass: a jumper from the result of the arithmetic bay back to its own input. */
function Jumper({ on, live, onChange }: { on: boolean; live: boolean; onChange: (on: boolean) => void }) {
  const root = useRef<THREE.Group>(null);
  const plug = useRef<THREE.Group>(null);
  const wire = useRef<THREE.InstancedMesh>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const held = useRef<{ x: number; z: number } | null>(null);
  const goal = on ? IN : PARK;
  const at = useRef({ x: goal[0], z: goal[2], lift: 0, m: new THREE.Matrix4(), still: false });
  useLayoutEffect(() => {
    at.current.still = false;
  }, [on]);
  useFrame((_, dt) => {
    const p = at.current;
    const h = held.current;
    if (p.still && !h) return;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(h ? 28 : 13) * Math.min(dt, 0.05));
    p.x += ((h?.x ?? goal[0]) - p.x) * k;
    p.z += ((h?.z ?? goal[2]) - p.z) * k;
    p.lift += ((h ? 0.42 : 0) - p.lift) * k;
    plug.current!.position.set(p.x, 0.1 + p.lift, p.z);
    p.still = !h && Math.abs(goal[0] - p.x) + Math.abs(goal[2] - p.z) + p.lift < 0.002;
    const sag = 0.72 - Math.min(0.4, Math.hypot(p.x - OUT[0], p.z - OUT[2]) * 0.12);
    for (let i = 0; i < BEADS; i += 1) {
      const t = i / (BEADS - 1);
      const arc = Math.sin(Math.PI * t);
      wire.current!.setMatrixAt(i, p.m.makeTranslation(OUT[0] + (p.x - OUT[0]) * t, 0.36 + p.lift * t + arc * sag * 0.6, OUT[2] + (p.z - OUT[2]) * t + arc * 0.16));
    }
    wire.current!.instanceMatrix.needsUpdate = true;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), e.point);
    const from = g.worldToLocal(e.point.clone());
    let moved = false;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        if (!moved && q.distanceTo(from) < 0.12) return;
        moved = true;
        at.current.still = false;
        held.current = { x: THREE.MathUtils.clamp(q.x, 3.4, 7), z: THREE.MathUtils.clamp(q.z, -0.7, 1) };
      },
      finish(commit) {
        const h = held.current;
        held.current = null;
        at.current.still = false;
        if (!commit) return;
        const next = moved && h ? Math.hypot(h.x - IN[0], h.z - IN[2]) < Math.hypot(h.x - PARK[0], h.z - PARK[2]) : !on;
        if (next !== on) {
          sfx('relay');
          onChange(next);
        }
      },
    });
  };
  return (
    <group ref={root}>
      <Block mat="blackSteel" size={[3.6, 0.08, 1.86]} position={[5.12, 0, 0.12]} bevel={0.04} cast={false} />
      {([OUT, IN] as const).map((p, i) => (
        <group key={i} position={[p[0], 0.05, p[2]]}>
          <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
            <torusGeometry args={[0.26, 0.06, 10, 32]} />
          </mesh>
          <mesh material={material('rubber')} position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.06, 28]} />
          </mesh>
          <Engraving text={i ? '运算入口' : '运算结果'} height={0.3} color="#f0e2bd" position={[0, 0.03, -0.5]} rotation={FLAT} />
        </group>
      ))}
      <Engraving text={on ? '' : '转发线没插'} height={0.28} color="#d8c9a2" position={[6.1, 0.05, 0.72]} rotation={FLAT} />
      <mesh material={material('brass')} position={[OUT[0], 0.22, OUT[2]]} castShadow>
        <cylinderGeometry args={[0.13, 0.16, 0.34, 20]} />
      </mesh>
      <instancedMesh ref={wire} args={[bead, material('rubber', on ? '#e8a33a' : '#a5482c'), BEADS]} castShadow frustumCulled={false} />
      <group ref={plug} position={[goal[0], 0.1, goal[2]]} {...handlers} onPointerDown={live ? down : undefined}>
        <mesh material={material('plastic', hot ? '#ffcf72' : '#d9662b')} position={[0, 0.16, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.2, 0.36, 24]} />
        </mesh>
        <mesh visible={false} position={[0, 0.2, 0]}>
          <boxGeometry args={[0.8, 0.6, 0.7]} />
        </mesh>
      </group>
    </group>
  );
}

const bubbleGeometry = new THREE.SphereGeometry(0.42, 28, 20);

export function Conveyor({ state, dispatch, live, own, ownNote }: { state: R07State; dispatch: (a: R07Action) => void; live: boolean; own: OwnProgram; ownNote: string }) {
  const sched = useMemo(() => beltSchedule(state), [state]);
  const mine = useMemo(() => ownRun(own), [own]);
  // the wire serves both programs; the small screen always shows what it means for the drawing
  const ownSched = useMemo(() => (mine ? beltSchedule({ ...state, own }) : null), [mine, own, state.forwarding]); // eslint-disable-line react-hooks/exhaustive-deps
  const pixels = useMemo(() => {
    const out = new Array<number>(256).fill(0);
    if (!mine || !ownSched) return out;
    for (const s of mine.stores) if (!state.own || ownSched.rows[s.row].mem <= state.cycle) out[s.pixel] = s.color;
    return out;
  }, [mine, ownSched, state.own, state.cycle]);
  const forwards = useMemo(() => forwardsAt(sched.rows, state.cycle), [sched, state.cycle]);
  const waiting = waitingFor(sched.rows, state.cycle);
  const bubbles = bubbleStations(sched, state.cycle);
  const queue = lineSlots(sched, state.cycle).filter((s) => s.station === 0).length;
  const { clock } = useReplay(`${state.cycle}:${state.forwarding}`, forwards.length ? [0.5] : [], () => sfx('tick', { gain: 0.5, pitch: 1.3 }));
  const trips = useMemo<Trip[]>(
    () => forwards.map((f) => ({ path: [[bayX(f.from), BAY_Y + 0.62, FACE_Z + 0.5], [bayX(f.from), BAY_Y + 1.16, FACE_Z + 0.5], [bayX(2), BAY_Y + 1.16, FACE_Z + 0.5], [bayX(2), BAY_Y + 0.3, FACE_Z + 0.5]], from: 0, to: 0.5, color: '#ffd35e' })),
    [forwards]
  );
  const same = useMemo(() => R07_DATA.every((d) => (r07Output(state.order, d) ?? []).join() === (r07Output(R07_IDENTITY, d) ?? []).join()), [state.order]);
  const got = r07Output(state.order, R07_DATA[0]);
  const want = r07Output(R07_IDENTITY, R07_DATA[0]);
  const stalls = useMemo(() => r07Schedule({ order: state.order, forwarding: true }).stallCycles > 0, [state.order]);

  const total = sched.totalCycles;
  const board = useMemo(
    () => [
      { text: `${total} 拍`, size: 0.74, color: !state.own && total <= R07_BUDGET ? GREEN : AMBER },
      { text: `停了 ${sched.stallCycles} 拍`, size: 0.36, color: sched.stallCycles ? RED : GREEN },
      { text: state.own ? `${sched.instructions} 条指令` : `目标 ${R07_BUDGET} 拍`, size: 0.34, color: '#d8c89c' },
    ],
    [total, sched, state.own]
  );
  const line = useMemo(() => {
    if (!state.own && !same) return { text: `次序乱了：结果变成 ${got?.join(' ') ?? '出错'}，该是 ${want?.join(' ')}。有人用了还没算好的数`, color: RED };
    if (waiting) return { text: `第 ${state.cycle} 拍：译码台在等 ${waiting}，后面全停，空出来的格子是气泡`, color: '#ffb08a' };
    if (forwards.length) return { text: `第 ${state.cycle} 拍：${forwards.map((f) => f.loc).join('、')} 刚算出来，顺着转发线直接送回运算台`, color: '#ffe08a' };
    if (state.guess !== null && state.forwarding && !state.own) return { text: `插了线，${stalls ? '还会停：取数要到访存台才拿得到' : '一拍也不停了'}。你${state.guess === stalls ? '猜对了' : '猜错了'}`, color: state.guess === stalls ? GREEN : RED };
    if (state.forwarding && !state.own && state.cycle === 0) return stalls ? { text: '插了线还停：取数要到访存台才拿得到。拖别的托盘来垫在中间', color: '#ffb08a' } : { text: '转发线加上换序，一拍也不停了', color: GREEN };
    if (state.cycle > 0) return { text: `第 ${state.cycle} 拍，最多五条指令同时在做`, color: '#e9dcb8' };
    return state.own ? { text: '这是第 1 幕那个画图程序。按「连续」，看它画得多慢', color: AMBER } : { text: '先猜：插上转发线以后，还会有指令停下来等吗？', color: AMBER };
  }, [state, same, waiting, forwards, stalls]); // eslint-disable-line react-hooks/exhaustive-deps
  const glass = useMemo(() => [{ ...line, size: Math.min(0.38, 9.3 / ([...line.text].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0) * 0.76)) }], [line]);
  return (
    <group>
      <Block mat="steel" size={[11.9, 0.16, 0.5]} position={[-1.83, BAY_Y - 0.76, FACE_Z + 0.2]} bevel={0.05} />
      {STAGE_NAMES.map((name, s) => (
        <Bay key={name} x={bayX(s)} name={s === 0 && queue > 1 ? `取指 ${queue} 条` : name} waiting={s === 1 && waiting !== null} live={forwards.length > 0 && s === 2} />
      ))}
      {[2, 3, 4].map((s) => (
        <Bubble key={s} x={bayX(s)} on={bubbles.includes(s)} />
      ))}
      <Couriers trips={trips} clock={clock} />
      <GlassDisplay position={[5.72, 7.95, FACE_Z + 0.16]} width={2.5} height={1.86} lines={board} />
      <LampScreen position={[5.72, 5.74, FACE_Z + 0.12]} size={2.2} pixels={pixels} />
      <Engraving text={ownSched ? `${ownNote}：${ownSched.totalCycles} 拍` : `${ownNote}还跑不通`} height={0.29} weight={700} color={PRINT} position={[5.72, 4.29, FACE_Z + 0.02]} />
      <Chart state={state} sched={sched} live={live} dispatch={dispatch} />
      <Trays state={state} sched={sched} live={live} dispatch={dispatch} />
      <OnDesk x={0}>
        <Block mat="rubber" size={[14.6, 0.08, 1.12]} position={[-0.55, 0.04, BELT_Z]} bevel={0.03} cast={false} />
        {[-1, 1].map((s) => (
          <Block key={s} mat="steel" size={[14.7, 0.14, 0.08]} position={[-0.55, 0.06, BELT_Z + s * 0.6]} bevel={0.03} />
        ))}
        <group position={[-2.4, 0.12, -0.3]} rotation={FLAT}>
          <GlassDisplay position={[0, 0, 0]} width={10.4} height={0.56} lines={glass} />
        </group>
        {(
          [
            ['走一拍', () => dispatch({ type: 'clock' }), false, undefined, 1.36],
            [state.playing ? '暂停' : '连续', () => dispatch({ type: 'play', on: !state.playing }), state.playing, '#9ccf9b', 1.2],
            ['从头', () => dispatch({ type: 'cycle', n: 0 }), false, undefined, 1.1],
            ['还会停', () => dispatch({ type: 'guess', stalls: true }), state.guess === true, '#c3d3d8', 1.3],
            ['不停了', () => dispatch({ type: 'guess', stalls: false }), state.guess === false, '#c3d3d8', 1.3],
            ['题目', () => dispatch({ type: 'load', own: null }), !state.own, undefined, 1.1],
            [ownNote, () => dispatch({ type: 'load', own }), state.own !== null, undefined, 2.3],
          ] as const
        ).map(([label, act, active, tint, w], i, all) => (
          <Key key={i} position={[-7.55 + all.slice(0, i).reduce((s, k) => s + k[4] + 0.12, 0) + w / 2, 0.02, 0.56]} width={w} depth={0.5} label={label} size={0.3} state="none" active={active} tint={tint} disabled={!live || (i === 6 && !mine)} onPress={act} />
        ))}
        <Jumper on={state.forwarding} live={live} onChange={(on) => dispatch({ type: 'forwarding', on })} />
      </OnDesk>
    </group>
  );
}

function Bay({ x, name, waiting, live }: { x: number; name: string; waiting: boolean; live: boolean }) {
  return (
    <group position={[x, BAY_Y, FACE_Z + 0.04]}>
      <Block mat="steel" size={[2.22, 1.9, 0.08]} bevel={0.05} />
      <Block mat="blackSteel" size={[2.06, 1.74, 0.1]} position={[0, 0, 0.01]} bevel={0.04} cast={false} />
      <Engraving glow text={name} height={0.33} weight={700} color={waiting ? RED : live ? '#ffe08a' : '#e9dcb8'} position={[-0.2, 0.7, 0.07]} />
      <mesh position={[0.86, 0.7, 0.07]}>
        <circleGeometry args={[0.1, 20]} />
        <meshBasicMaterial color={waiting ? '#ff5f4d' : live ? '#ffd35e' : '#33413f'} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** An empty place moving through the machine: a glass float with nothing in it. */
function Bubble({ x, on }: { x: number; on: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const size = useSpring(on ? 1 : 0, 300, 16);
  useFrame(({ clock }) => {
    const g = ref.current!;
    g.visible = size.current > 0.02;
    g.scale.setScalar(Math.max(0.001, size.current));
    g.position.y = BAY_Y - 0.2 + (stageBridge.motionReduced() ? 0 : Math.sin(clock.elapsedTime * 2.4 + x) * 0.05);
  });
  return (
    <group ref={ref} position={[x, BAY_Y - 0.2, FACE_Z + 0.42]} visible={false}>
      <mesh geometry={bubbleGeometry} material={material('glass')} />
      <Engraving glow text="气泡" height={0.36} color="#e4ecea" position={[0, 0, 0.1]} />
    </group>
  );
}
