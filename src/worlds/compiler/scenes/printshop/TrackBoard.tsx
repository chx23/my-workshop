import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { toI16 } from '../../../cpu/engine/isa.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { inputsFor, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { PLATE, laneBetween, planTrack, rideTrack, visitsAt, type Lane, type Point, type Track, type Trip, type Visit } from '../trackPlan.ts';
import { Bell, Bet, Board, Desk, Fault, Hand, InputKeys, LINE_H, Opening, Pieces, SetLine, around, hex3, signed, useGalley, usePlayhead, type Piece, type Playhead } from './bench.tsx';
import { BOARD_Y, BOARD_Z, LEAN } from './layout.ts';
import { INK, Printed, RUNNING, Rim, WRONG, type Socket } from './parts.tsx';

const BOARD = { x: -2.0, y: BOARD_Y, z: BOARD_Z, height: 7.35 } as const;
/** What stands inside a block is set in from the left, as in the source. */
const INDENT = 0.14;

const PIECES: readonly Piece[] = [
  { label: 'while (b != 0)', text: 'while (b != 0) {\n}', width: 2.5, at: [-2.3, -0.36], hollow: true },
  { label: 'if (b != 0)', text: 'if (b != 0) {\n}', width: 2.05, at: [0.08, -0.36], hollow: true },
  { label: 'int t = a % b;', text: 'int t = a % b;', width: 2.5, at: [-2.3, 0.3] },
  { label: 'a = b;', text: 'a = b;', width: 1.18, at: [-0.36, 0.3] },
  { label: 'b = t;', text: 'b = t;', width: 1.18, at: [0.92, 0.3] },
];

/**
 * A program laid out as a sloping track. The carriage follows the real run: below every condition a
 * switch sends it straight on or round the side, and a loop hoists it back to its condition.
 */
export function TrackBoard({ state, dispatch, live, grade }: { state: CompilerState; dispatch: (a: CompilerAction) => void; live: boolean; grade: GradeResult | null }) {
  const { compiled, source, machine } = state;
  const inputs = inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase);
  const track = useMemo(() => planTrack(compiled, source), [compiled, source]);
  const trip = useMemo(() => rideTrack(compiled, inputs, track), [compiled, inputs, track]);
  const reached = machine ? visitsAt(trip.visits, machine.instructionCount) : 0;
  const k = Math.min(1, BOARD.height / (track.height + 0.75));
  const loop = track.stops.some((s) => s.loop);
  const last = trip.visits[trip.visits.length - 1];
  const runaway = Boolean(machine && trip.endless && last && machine.instructionCount > last.at);
  const done = Boolean(machine?.halted) && !runaway;
  const goal = Math.max(0, reached - 1);
  // a run without an end goes on from the last time it stood at the same stop
  const again = useMemo(() => (runaway ? trip.visits.map((v) => v.stop).lastIndexOf(trip.visits[goal]?.stop, goal - 1) : -1), [runaway, trip, goal]);
  const head = usePlayhead({ goal, started: Boolean(machine), seconds: pace, runs: trip, loop: again >= 0 ? again : null });
  const arrived = head.now >= goal;
  // a program still open is open just before it prints its result
  const print = track.stops.find((s) => s.depth === 0 && s.text.startsWith('out('));
  const open = print && track.gaps.find((g) => g.depth === 0 && g.gap.offset <= print.span.start && source.slice(g.gap.offset, print.span.start).trim() === '');
  const galley = useGalley({ source, dispatch, places: track.gaps, fallback: open?.gap.id ?? null });
  // sockets are given in the frame of the station
  const place = (x: number, y: number): readonly [number, number, number] => [x * k + BOARD.x, BOARD.y + y * k * Math.cos(LEAN), BOARD.z - y * k * Math.sin(LEAN) + 0.2];
  const sockets: Socket[] = track.gaps.map((g) => ({ id: g.gap.id, at: place(PLATE.x + g.depth * INDENT, g.y), radius: 0.7 }));
  const next = trip.visits[reached];
  const step = () => dispatch({ type: 'step', count: next ? Math.max(1, next.at - (machine && !machine.halted ? machine.instructionCount : 0)) : 60 });

  return (
    <group userData={{ station: true }}>
      <Board />
      <group position={[BOARD.x, BOARD.y, BOARD.z]} rotation={[-LEAN, 0, 0]} scale={k}>
        <Rails track={track} />
        {track.stops.map((s) => (
          <SetLine
            key={s.id}
            at={[PLATE.x + s.depth * INDENT, s.y, 0.04]}
            span={s.span}
            text={s.text}
            width={plateWidth(s.depth)}
            test={s.kind === 'test'}
            addr={s.from >= 0 ? hex3(s.from) : undefined}
            limit={18}
            hot={state.selection?.kind === 'node' && state.selection.nodeId === s.nodeId}
            live={live}
            galley={galley}
            sockets={sockets}
            onPick={() => dispatch({ type: 'select', selection: { kind: 'node', nodeId: s.nodeId } })}
          />
        ))}
        {live
          ? track.gaps.map((g) => {
              const lit = galley.over === g.gap.id;
              const main = g.gap === galley.spare;
              // the marked place also shows where a clicked piece goes, so it stays while a loop is being filled
              if (!lit && !galley.holding && !(main && (galley.caret || !loop))) return null;
              return <Opening key={g.gap.id} position={[PLATE.x + g.depth * INDENT, g.y, 0.06]} width={plateWidth(g.depth)} lit={lit} main={main} />;
            })
          : null}
        {track.jumps.map((j, i) => (
          <JumpStrip key={i} at={j.at} side={j.side} text={j.text} />
        ))}
        {track.stops.length ? <Carriage track={track} trip={trip} reached={reached} started={Boolean(machine)} head={head} /> : null}
      </group>
      <Gauges trip={trip} visit={machine ? trip.visits[head.now] : undefined} out={machine ? machine.outNum.map(toI16) : []} endless={runaway} done={done && arrived} fault={Boolean(machine?.fault)} />
      {loop ? (
        <Bet
          position={[3.95, 7.8, -0.35]}
          rotation={[-LEAN, 0, 0]}
          question="猜：要转几圈？"
          answer={runaway ? '一直在转，出不来' : done && arrived ? `转了 ${trip.laps} 圈` : null}
          verdict={done && state.guess !== null ? state.guess === trip.laps : null}
          bad={runaway}
          choices={around(trip.endless ? 3 : trip.laps, inputs.reduce((a, b) => a + toI16(b), 0))}
          guess={state.guess}
          live={live && compiled.ok}
          onGuess={(value) => dispatch({ type: 'guess', value })}
        />
      ) : null}
      <Bell grade={grade} position={[-3.4, 4.75, 0.3]} />
      {!compiled.ok ? <Fault text={compiled.diagnostics[0].message} /> : null}
      <Desk>
        <Pieces pieces={PIECES} galley={galley} sockets={sockets} live={live} />
        <InputKeys state={state} live={live} at={[-0.9, 0.82]} onPick={(index) => dispatch({ type: 'selectInputs', index })} />
        <Hand live={live && compiled.ok} done={done} onStep={step} onRun={() => dispatch({ type: done || runaway ? 'resetMachine' : 'run' })} />
      </Desk>
    </group>
  );
}
const plateWidth = (depth: number) => PLATE.width - 2 * depth * INDENT;

const TINTS: Record<Lane['kind'], string> = { next: '#59625f', yes: '#3d8262', no: '#a8452f', back: '#b58a35' };
const unit = blockGeometry(1, 1, 1, 0.02);
const bedMaterial = new THREE.MeshStandardMaterial({ metalness: 0.2, roughness: 0.6 });

/** All rails in two draw calls: a coloured bed that says which way it is, and a steel rail on it. */
function Rails({ track }: { track: Track }) {
  const parts = useMemo(() => track.lanes.flatMap((l) => l.points.slice(1).map((b, i) => ({ a: l.points[i], b, kind: l.kind }))).filter((p) => p.a[0] !== p.b[0] || p.a[1] !== p.b[1]), [track]);
  const bed = useRef<THREE.InstancedMesh>(null);
  const rail = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const lay = (mesh: THREE.InstancedMesh, wide: number, high: number, z: number) => {
      parts.forEach(({ a, b, kind }, i) => {
        const w = Math.abs(b[0] - a[0]) + wide;
        const h = Math.abs(b[1] - a[1]) + wide;
        // side roads lie a hair lower than the main line, so crossings never flicker
        const dz = kind === 'no' ? -0.012 : kind === 'back' ? -0.006 : 0;
        mesh.setMatrixAt(i, m.makeScale(w, h, high).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z + dz));
        if (mesh === bed.current) mesh.setColorAt(i, c.set(TINTS[kind]));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    if (!parts.length) return;
    lay(bed.current!, 0.24, 0.08, -0.12);
    lay(rail.current!, 0.07, 0.1, -0.06);
  }, [parts]);
  if (!parts.length) return null;
  return (
    <group key={parts.length}>
      <instancedMesh ref={bed} args={[unit, bedMaterial, parts.length]} receiveShadow />
      <instancedMesh ref={rail} args={[unit, material('iron', '#8b9691'), parts.length]} castShadow receiveShadow />
    </group>
  );
}

function JumpStrip({ at, side, text }: { at: Point; side: 'left' | 'right'; text: string }) {
  const w = text.length * 0.175 + 0.2;
  const s = side === 'right' ? 1 : -1;
  return (
    <group position={[at[0] + s * (w / 2 + 0.16), at[1], 0]}>
      <Block mat="paper" tint="#d8ccb0" size={[w, 0.34, 0.04]} bevel={0.01} />
      <Printed mono text={text} height={0.36} weight={700} color={side === 'right' ? '#8c2f1e' : '#7a5410'} position={[0, 0, 0.026]} />
    </group>
  );
}

/** Seconds per stop: a short trip can be watched stop by stop, a long one is hurried along. */
const pace = (left: number) => (left > 60 ? 0.035 : left > 24 ? 0.12 : 0.3);

/** The carriage on its way. It always goes through every stop and lane the machine went through. */
function Carriage({ track, trip, reached, started, head: { at, now } }: { track: Track; trip: Trip; reached: number; started: boolean; head: Playhead }) {
  const ref = useRef<THREE.Group>(null);
  const stops = useMemo(() => new Map(track.stops.map((s) => [s.id, s])), [track]);
  // one path per hop, kept with its length so the carriage keeps an even speed round the bends
  const legs = useMemo(() => trip.visits.slice(1).map((v, i) => {
    const a = stops.get(trip.visits[i].stop);
    const b = stops.get(v.stop);
    const points: readonly Point[] = (a && b && laneBetween(track, a.id, b.id)?.points) || [[0, a?.y ?? 0], [0, b?.y ?? 0]];
    const lengths = points.slice(1).map((p, j) => Math.abs(p[0] - points[j][0]) + Math.abs(p[1] - points[j][1]));
    return { points, lengths, total: lengths.reduce((s, n) => s + n, 0) };
  }), [trip, track, stops]);
  useFrame(() => {
    const i = Math.min(Math.floor(at.current), Math.max(0, legs.length - 1));
    const leg = legs[i];
    if (!leg) {
      ref.current!.position.set(0, stops.get(trip.visits[0]?.stop ?? '')?.y ?? 0, 0.1);
      return;
    }
    let d = (at.current - i) * leg.total;
    let j = 0;
    while (j < leg.lengths.length - 1 && d > leg.lengths[j]) d -= leg.lengths[j++];
    const [a, b] = [leg.points[j], leg.points[j + 1]];
    const t = leg.lengths[j] ? Math.min(1, d / leg.lengths[j]) : 1;
    ref.current!.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.1);
  });
  const stop = started ? stops.get(trip.visits[now]?.stop ?? '') : undefined;
  const off = stop?.kind === 'test' && now < reached && trip.visits[now + 1] && laneBetween(track, stop.id, trip.visits[now + 1].stop)?.kind === 'no';
  return (
    <group>
      {stop ? <Rim on size={[plateWidth(stop.depth) + 0.1, LINE_H + 0.1, 0.1]} position={[PLATE.x + stop.depth * INDENT, stop.y, 0]} color={off ? WRONG : RUNNING} /> : null}
      <group ref={ref}>
        <Block mat="brass" size={[0.4, 0.34, 0.22]} position={[0, 0, 0.08]} bevel={0.07} />
        {[-1, 1].map((x) => (
          <mesh key={x} rotation={[0, 0, Math.PI / 2]} position={[x * 0.2, 0, 0.02]} material={material('blackSteel')} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 0.07, 20]} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.2]} material={started ? lampOn : lampOff}>
          <sphereGeometry args={[0.09, 18, 14]} />
        </mesh>
      </group>
    </group>
  );
}
const lampOn = new THREE.MeshBasicMaterial({ color: RUNNING, toneMapped: false });
const lampOff = new THREE.MeshStandardMaterial({ color: '#3a5a52', roughness: 0.3 });

/** The variables as they stand where the carriage is, and the strip with what was printed. */
function Gauges({ trip, visit, out, endless, done, fault }: { trip: Trip; visit: Visit | undefined; out: readonly number[]; endless: boolean; done: boolean; fault: boolean }) {
  return (
    <group position={[-3.45, 7.75, -0.45]} rotation={[-LEAN, 0, 0]}>
      {trip.names.slice(0, 4).map((n, i) => (
        <group key={n} position={[0, -i * 0.52, 0]}>
          <Block mat="walnut" tint="#6b4e38" size={[1.3, 0.46, 0.12]} bevel={0.04} />
          <Printed mono text={n} height={0.36} weight={700} color="#f0e2c2" position={[-0.45, 0, 0.065]} />
          <Block mat="plastic" tint="#0f1413" size={[0.82, 0.34, 0.03]} position={[0.18, 0, 0.06]} bevel={0.02} cast={false} />
          <Printed mono text={visit ? signed(visit.vars[i]) : '·'} height={0.34} weight={700} color="#8fe9cf" position={[0.18, 0, 0.08]} />
        </group>
      ))}
      <group position={[0, -trip.names.length * 0.52 - 0.12, 0]}>
        <Block mat="paper" tint="#d8ccb0" size={[1.3, 0.62, 0.04]} />
        <Printed text={fault ? '出错停下' : endless ? '停不下来' : done ? '印出' : '还没印'} height={0.25} color={endless || fault ? '#8c2f1e' : INK} position={[0, done && out.length ? 0.17 : 0, 0.026]} />
        {done && out.length ? <Printed mono text={out.slice(-3).map(signed).join(' ')} height={0.38} weight={700} color={INK} position={[0, -0.12, 0.026]} /> : null}
      </group>
    </group>
  );
}
