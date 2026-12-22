import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { inputsFor, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { listProgram, sortedRun, traceSort, type Listing, type SortBlock, type SortMoment } from '../sortPlan.ts';
import { visitsAt } from '../trackPlan.ts';
import { Bell, Bet, Board, Desk, Fault, Hand, InputKeys, LINE_H, Opening, Pieces, SetLine, around, signed, useGalley, usePlayhead, type Piece } from './bench.tsx';
import { BOARD_Y, BOARD_Z, LEAN } from './layout.ts';
import { AMBER, CREAM, INK, Printed, RUNNING, Rim, Tag, type Socket } from './parts.tsx';

const shift = (sign: string) => `while (j >= 0 && arr[j] ${sign} key) {\n  arr[j + 1] = arr[j];\n  j = j - 1;\n}`;
const PIECES: readonly Piece[] = [
  { label: 'i 从 1 走到 n − 1', text: 'i = 1;\nwhile (i < n) {\n  i = i + 1;\n}', width: 2.15, at: [-2.55, -0.36], ui: true, hollow: true },
  { label: '取出第 i 块', text: 'int key = arr[i];\nint j = i - 1;', width: 1.55, at: [-0.6, -0.36], ui: true },
  { label: '放进空位', text: 'arr[j + 1] = key;', width: 1.4, at: [0.98, -0.36], ui: true },
  { label: '比它大的右移', text: shift('>'), width: 1.75, at: [-2.75, 0.3], ui: true },
  { label: '比它小的右移', text: shift('<'), width: 1.75, at: [-0.9, 0.3], ui: true },
  { label: '放在第 j 格', text: 'arr[j] = key;', width: 1.6, at: [0.88, 0.3], ui: true },
];

const PITCH = 1.12;
const ROW = { y: 2.12, z: 1.55 } as const;
const STEP = 0.52;
const LINE_W = 5.7;
const cellX = (i: number, n: number) => (i - (n - 1) / 2) * PITCH;

/** Seconds per moment: reading in and printing are quick, the sorting can be followed. */
const pace = (left: number) => (left > 40 ? 0.1 : left > 22 ? 0.25 : 0.38);

/** The array as blocks on a bench, and the program that sorts them, set in lines above it. */
export function SortBench({ state, dispatch, live, grade, closing }: { state: CompilerState; dispatch: (a: CompilerAction) => void; live: boolean; grade: GradeResult | null; closing: boolean }) {
  const { compiled, source, machine } = state;
  const inputs = inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase);
  const listing = useMemo(() => listProgram(compiled, source), [compiled, source]);
  const run = useMemo(() => traceSort(compiled, inputs), [compiled, inputs]);
  const reached = machine ? visitsAt(run.moments, machine.instructionCount) : 0;
  // in the closing scene the blocks go through the whole run once more, whether or not the player had run it
  const goal = machine ? reached : closing ? run.moments.length : 0;
  const head = usePlayhead({ goal, started: Boolean(machine) || closing, seconds: pace, runs: run });
  const moment = head.now ? run.moments[head.now - 1] : null;
  const settled = head.now >= goal;
  const last = run.moments[run.moments.length - 1];
  const runaway = Boolean(machine && run.endless && (!last || machine.instructionCount > last.at));
  const done = Boolean(machine?.halted) && !runaway;
  const galley = useGalley({ source, dispatch, places: listing.gaps, fallback: listing.open });
  const k = Math.min(0.82, 4.25 / (listing.height * STEP + 0.1));
  const sockets: Socket[] = listing.gaps.map((g) => {
    const y = g.y * STEP * k;
    return { id: g.gap.id, at: [LEFT + (LINE_W / 2) * k, BOARD_Y + y * Math.cos(LEAN), BOARD_Z - y * Math.sin(LEAN) + 0.2], radius: 0.6 };
  });
  // the first turn reads the whole array in; after that one thing happens at a time
  const read = run.moments.findIndex((m) => m.kind !== 'in');
  const next = run.moments[reached < read ? read - 1 : reached];
  const step = () => dispatch({ type: 'step', count: next ? Math.max(1, next.at - (machine && !machine.halted ? machine.instructionCount : 0)) : 60 });

  return (
    <group userData={{ station: true }}>
      <Board />
      <group position={[LEFT, BOARD_Y, BOARD_Z]} rotation={[-LEAN, 0, 0]} scale={k}>
        <Program listing={listing} state={state} moment={moment} live={live} galley={galley} sockets={sockets} dispatch={dispatch} />
      </group>
      <Bench run={run.blocks} moment={moment} waiting={inputs.slice(1).length} />
      <Readings moment={closing ? null : moment} out={run.after} state={runaway ? 'endless' : machine?.fault ? 'fault' : (done || closing) && settled ? 'done' : 'idle'} />
      {run.moves > 0 || runaway ? (
        <Bet
          position={[3.98, 7.85, -0.35]}
          rotation={[-LEAN, 0, 0]}
          question="猜：一共挪几次？"
          answer={runaway ? '停不下来' : (done || closing) && settled ? `挪了 ${run.moves} 次` : null}
          verdict={done && state.guess !== null ? state.guess === run.moves : null}
          bad={runaway}
          choices={around(run.endless ? 3 : run.moves, inputs.reduce((a, b) => a + b, 0))}
          guess={state.guess}
          live={live && compiled.ok}
          onGuess={(value) => dispatch({ type: 'guess', value })}
        />
      ) : null}
      <Bell grade={grade} position={[3.55, 4.75, 0.3]} />
      {!compiled.ok ? <Fault text={compiled.diagnostics[0].message} /> : null}
      <Desk>
        {closing ? null : <Pieces pieces={PIECES} galley={galley} sockets={sockets} live={live} />}
        <InputKeys state={state} live={live} stacked={closing} at={closing ? [0.1, -0.44] : [-0.9, 0.82]} onPick={(index) => dispatch({ type: 'selectInputs', index })} />
        <Hand live={live && compiled.ok} done={done || runaway} onStep={step} onRun={() => dispatch({ type: done || runaway ? 'resetMachine' : 'run' })} />
      </Desk>
    </group>
  );
}
const LEFT = -3.95;

function Program({ listing, state, moment, live, galley, sockets, dispatch }: {
  listing: Listing;
  state: CompilerState;
  moment: SortMoment | null;
  live: boolean;
  galley: ReturnType<typeof useGalley>;
  sockets: readonly Socket[];
  dispatch: (a: CompilerAction) => void;
}) {
  // the row the machine is in: the innermost one that holds the place in the source
  const at = moment && moment.offset >= 0 ? listing.rows.filter((r) => r.span.start <= moment.offset && moment.offset < r.span.end).pop() : undefined;
  const w = (depth: number) => LINE_W - depth * 0.3;
  return (
    <group>
      {listing.rows.map((r) => {
        const x = r.depth * 0.3 + w(r.depth) / 2;
        const on = at === r;
        if (r.closed) {
          return (
            <group key={r.id} position={[x, r.y * STEP, 0]}>
              <Rim on={on} size={[w(0) + 0.1, LINE_H + 0.08, 0.1]} color={RUNNING} />
              <Block mat="walnut" tint="#4b382b" size={[w(0), LINE_H - 0.02, 0.14]} bevel={0.04} />
              <Printed text={r.text} height={0.38} color="#e6d6b4" position={[0, 0, 0.075]} />
            </group>
          );
        }
        return (
          <group key={r.id}>
            <Rim on={on} size={[w(r.depth) + 0.1, LINE_H + 0.1, 0.1]} position={[x, r.y * STEP, 0]} color={RUNNING} />
            <SetLine
              at={[x, r.y * STEP, 0.04]}
              span={r.span}
              text={r.text}
              width={w(r.depth)}
              test={r.test}
              hot={state.selection?.kind === 'node' && state.selection.nodeId === r.nodeId}
              live={live}
              galley={galley}
              sockets={sockets}
              onPick={() => dispatch({ type: 'select', selection: { kind: 'node', nodeId: r.nodeId } })}
            />
          </group>
        );
      })}
      {live
        ? listing.gaps.map((g) => {
            const lit = galley.over === g.gap.id;
            const main = g.gap === galley.spare;
            if (!lit && !galley.holding && !(main && (galley.caret || listing.rows.length < 4))) return null;
            return <Opening key={g.gap.id} position={[g.depth * 0.3 + w(g.depth) / 2, g.y * STEP, 0.08]} width={w(g.depth)} lit={lit} main={main} />;
          })
        : null}
    </group>
  );
}

/* ---------------- the bench ---------------- */

const tall = (v: number, lo: number, hi: number) => 0.62 + (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 0.95;

function Bench({ run, moment, waiting }: { run: readonly SortBlock[]; moment: SortMoment | null; waiting: number }) {
  const n = Math.max(waiting, moment?.cells.length ?? 0, 1);
  const values = run.map((b) => b.value);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const hole = moment && moment.held !== null ? moment.cells.findIndex((c) => c === null) : -1;
  const sorted = moment ? sortedRun(moment.memory) : 0;
  const width = n * PITCH + 0.3;
  return (
    <group position={[0, ROW.y, ROW.z]}>
      <Block mat="iron" tint="#333c3a" size={[8.2, 0.16, 1.0]} position={[0, -0.09, 0]} bevel={0.04} />
      <Block mat="blackSteel" tint="#1d2423" size={[8.2, 0.86, 0.12]} position={[0, -0.55, 0.42]} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[cellX(i, n), 0, 0]}>
          <Block mat="blackSteel" tint="#141a19" size={[0.98, 0.03, 0.7]} position={[0, 0.0, 0]} bevel={0.01} cast={false} />
          <Block mat="copper" tint="#8f5735" size={[0.92, 0.36, 0.03]} position={[0, -0.36, 0.49]} bevel={0.02} cast={false} />
          <Printed mono text={moment && i < moment.memory.length ? signed(moment.memory[i]) : '·'} height={0.36} weight={700} color="#ffe6c8" position={[0, -0.36, 0.51]} />
          <Printed mono text={`arr[${i}]`} height={0.27} color="#a7b2ae" position={[0, -0.69, 0.49]} />
        </group>
      ))}
      {sorted > 1 ? <Block mat="enamel" tint="#2f7a5a" size={[sorted * PITCH - 0.1, 0.07, 0.06]} position={[(cellX(0, n) + cellX(sorted - 1, n)) / 2, -0.1, 0.52]} bevel={0.02} cast={false} /> : null}
      <Cursors moment={moment} n={n} width={width} />
      {run.map((b) => {
        if (!moment) return null;
        const h = tall(b.value, lo, hi);
        const slot = moment.cells.indexOf(b.id);
        const gone = moment.lost.indexOf(b.id);
        if (slot < 0 && moment.held !== b.id && gone < 0) return null;
        const held = moment.held === b.id;
        const at: V3 = held ? [cellX(hole < 0 ? n - 1 : hole, n), 0.2, 0.62] : slot >= 0 ? [cellX(slot, n), 0.02, 0] : [3.75, 0.02 + gone * 0.32, 0.1];
        return <Slab key={b.id} block={b} height={h} at={at} small={gone >= 0 && slot < 0 && !held} rim={held ? AMBER : moment.slot === slot && moment.kind !== 'end' ? (moment.kind === 'look' ? CREAM : RUNNING) : null} />;
      })}
      {moment?.lost.length ? <Tag text="盖掉了" width={0.95} position={[3.62, -0.4, 0.52]} tint="#7d281d" /> : null}
    </group>
  );
}

/** One element of the array: the higher the block, the larger the number. */
function Slab({ block, height, at, small, rim }: { block: SortBlock; height: number; at: V3; small: boolean; rim: string | null }) {
  const ref = useRef<THREE.Group>(null);
  const born = useRef(true);
  const goal = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const g = ref.current!;
    goal.set(...at);
    if (born.current) {
      born.current = false;
      g.position.copy(goal);
      if (!stageBridge.motionReduced()) g.position.y += 1.1;
    }
    g.position.lerp(goal, stageBridge.motionReduced() ? 1 : 1 - Math.exp(-13 * Math.min(dt, 0.05)));
  });
  const s = small ? 0.5 : 1;
  return (
    <group ref={ref} scale={s}>
      <Rim on={Boolean(rim)} size={[0.94, height + 0.1, 0.44]} position={[0, height / 2, -0.02]} color={rim ?? AMBER} />
      <Block mat="ceramic" tint={rim === AMBER ? '#dcae55' : '#cdbf9c'} size={[0.84, height, 0.5]} position={[0, height / 2, 0]} bevel={0.05} />
      <Block mat="brass" size={[0.84, 0.07, 0.52]} position={[0, 0.05, 0]} cast={false} />
      <Printed mono text={signed(block.value)} height={0.48} weight={700} color={INK} position={[0, height - 0.29, 0.256]} />
    </group>
  );
}

/** Two brass riders on a rail over the bench: where the program's `i` and `j` point. */
function Cursors({ moment, n, width }: { moment: SortMoment | null; n: number; width: number }) {
  const i = moment?.vars.i;
  const j = moment?.vars.j;
  return (
    <group position={[0, 1.88, -0.36]}>
      <Block mat="brass" tint="#a98650" size={[width + 1.2, 0.05, 0.05]} cast={false} />
      {i !== undefined && i <= n ? <Rider name="i" x={cellX(i, n)} tint="#8a6a2c" /> : null}
      {j !== undefined && moment?.held !== null && j >= -1 && j <= n ? <Rider name="j" x={cellX(j, n)} tint="#2c6b57" /> : null}
    </group>
  );
}
function Rider({ name, x, tint }: { name: string; x: number; tint: string }) {
  const ref = useRef<THREE.Group>(null);
  const first = useRef(true);
  useFrame((_, dt) => {
    ref.current!.position.x += (x - ref.current!.position.x) * (first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-13 * Math.min(dt, 0.05)));
    first.current = false;
  });
  return (
    <group ref={ref}>
      <Block mat="enamel" tint={tint} size={[0.4, 0.38, 0.12]} position={[0, 0.04, 0.04]} bevel={0.05} />
      <Printed mono text={name} height={0.36} weight={700} color="#fff3dc" position={[0, 0.05, 0.11]} />
      <mesh position={[0, -0.24, 0.04]} rotation={[0, 0, Math.PI]}>
        <coneGeometry args={[0.1, 0.18, 4]} />
        <meshStandardMaterial color={tint} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** What is in the hand, and the strip the printer has put out. */
function Readings({ moment, out, state }: { moment: SortMoment | null; out: readonly number[]; state: 'idle' | 'done' | 'endless' | 'fault' }) {
  const shown = moment ? (['i', 'j', 'key'] as const).filter((v) => moment.vars[v] !== undefined) : [];
  return (
    <group position={[2.5, 6.5, -0.1]} rotation={[-LEAN, 0, 0]}>
      {shown.map((v, i) => (
        <group key={v} position={[-0.55 + i * 0.86, 0, 0]}>
          <Block mat="walnut" tint="#6b4e38" size={[0.8, 0.72, 0.1]} bevel={0.04} />
          <Printed mono text={v} height={0.28} weight={700} color="#f0e2c2" position={[0, 0.2, 0.055]} />
          <Block mat="plastic" tint="#0f1413" size={[0.68, 0.36, 0.03]} position={[0, -0.12, 0.05]} bevel={0.02} cast={false} />
          <Printed mono text={signed(moment!.vars[v])} height={0.32} weight={700} color="#8fe9cf" position={[0, -0.12, 0.07]} />
        </group>
      ))}
      <group position={[0.3, -0.75, 0]}>
        <Block mat="paper" tint="#d8ccb0" size={[2.5, 0.42, 0.04]} />
        <Printed mono={state === 'done'} text={state === 'done' ? out.map(signed).join(' ') : state === 'endless' ? '停不下来' : state === 'fault' ? '出错停下' : '还没印'} height={state === 'done' ? Math.min(0.36, 2.3 / (out.map(signed).join(' ').length * 0.445)) : 0.28} weight={700} color={state === 'endless' || state === 'fault' ? '#8c2f1e' : INK} position={[0, 0, 0.026]} />
      </group>
    </group>
  );
}
