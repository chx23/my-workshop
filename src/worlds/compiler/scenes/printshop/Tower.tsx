import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { toI16 } from '../../../cpu/engine/isa.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { inputsFor, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { functionOf, replaceSpan } from '../../levels/galley.ts';
import { lastReturn, traceCalls, worked } from '../framePlan.ts';
import { visitsAt } from '../trackPlan.ts';
import { Bell, Bet, Board, Desk, Fault, Hand, InputKeys, Pieces, Slug, around, signed, usePlayhead, type Piece } from './bench.tsx';
import { BOARD_Y, BOARD_Z, LEAN } from './layout.ts';
import { AMBER, CREAM, INK, Printed, RUNNING, Rim, Tag, type Socket } from './parts.tsx';

const PIECES: readonly Piece[] = [
  { label: 'n * fact(n - 1)', text: 'n * fact(n - 1)', width: 2.6, at: [-2.3, -0.34] },
  { label: 'n + fact(n - 1)', text: 'n + fact(n - 1)', width: 2.6, at: [0.42, -0.34] },
  { label: 'n * fact(n)', text: 'n * fact(n)', width: 2.1, at: [-2.55, 0.3] },
  { label: 'n', text: 'n', width: 0.8, at: [-1.0, 0.3] },
];

const FLOOR = 1.72;
const RISE = 0.8;
const SHOWN = 7;
const TOWER_X = -1.85;
const RULE = { x: 2.22, y: -1.35 } as const;
const pace = (left: number) => (left > 20 ? 0.12 : 0.55);

/** Every call puts a new workbench on top of the one that has to wait for it. */
export function Tower({ state, dispatch, live, grade }: { state: CompilerState; dispatch: (a: CompilerAction) => void; live: boolean; grade: GradeResult | null }) {
  const { compiled, source, machine } = state;
  const inputs = inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase);
  const run = useMemo(() => traceCalls(compiled, inputs), [compiled, inputs]);
  const reached = machine ? visitsAt(run.moments, machine.instructionCount) : 0;
  const head = usePlayhead({ goal: reached, started: Boolean(machine), seconds: pace, runs: run });
  const moment = head.now ? run.moments[head.now - 1] : null;
  const settled = head.now >= reached;
  const last = run.moments[run.moments.length - 1];
  const runaway = Boolean(machine && run.endless && last && machine.instructionCount >= last.at);
  const done = Boolean(machine?.halted) && settled && !runaway;
  const next = run.moments[reached];
  const step = () => dispatch({ type: 'step', count: next ? Math.max(1, next.at - (machine && !machine.halted ? machine.instructionCount : 0)) : 60 });

  const frames = moment?.frames ?? [];
  const calls = frames.filter((f) => f.fn === 'fact');
  const back = lastReturn(compiled, 'fact');
  const fact = functionOf(compiled.ast, 'fact');
  const base = fact?.body.statements.find((s) => s.kind === 'IfStmt');
  const rule = back?.value ? source.slice(back.value.span.start, back.value.span.end) : null;
  const [over, setOver] = useState(false);
  const socket: Socket = { id: 'rule', at: [RULE.x, BOARD_Y + RULE.y * Math.cos(LEAN), BOARD_Z - RULE.y * Math.sin(LEAN) + 0.2], radius: 1.5 };
  const put = ({ text }: Pick<Piece, 'text'>, to: string | null) => {
    if (to && back?.value) dispatch({ type: 'edit', source: replaceSpan(source, back.value.span, text) });
  };
  const n = toI16(inputs[0] ?? 0);
  // the stack keeps growing past the frame, so only its top is drawn and the rest is counted
  const hidden = Math.max(0, calls.length - SHOWN);
  const high = runaway && settled ? Math.max(run.depth, (machine?.stats.maxCallDepth ?? 1) - 1) : calls.length;

  return (
    <group userData={{ station: true }}>
      <Board />
      <group position={[0, BOARD_Y, BOARD_Z]} rotation={[-LEAN, 0, 0]}>
        <Printed text="fact(n) 怎么算" height={0.3} color="#cfc3a6" position={[RULE.x - 0.6, 0.28, -0.08]} />
        {base?.kind === 'IfStmt' ? (
          <>
            <group position={[RULE.x, -0.2, 0]}>
              <Slug test text={`if (${source.slice(base.condition.span.start, base.condition.span.end)})`} width={3.4} rim={null} />
            </group>
            <group position={[RULE.x + 0.15, -0.72, 0]}>
              <Slug text={source.slice(base.thenBranch.span.start, base.thenBranch.span.end).replace(/[{}\s]+/g, ' ').trim()} width={3.1} rim={calls.length && Number(calls[calls.length - 1].cells[0]?.value) <= 1 ? RUNNING : null} />
            </group>
          </>
        ) : null}
        {rule !== null ? (
          <group
            position={[RULE.x, RULE.y, 0]}
            onClick={live && back ? (e) => (e.stopPropagation(), dispatch({ type: 'select', selection: { kind: 'node', nodeId: back.nodeId } })) : undefined}
          >
            <Slug text={`return ${rule};`} width={3.4} rim={over ? AMBER : state.selection?.kind === 'node' && state.selection.nodeId === back?.nodeId ? CREAM : null} />
          </group>
        ) : null}
        <Bet
          position={[RULE.x + 1.7, -2.3, 0]}
          question="猜：最多叠几层？"
          answer={runaway && settled ? '栈满了，停不下来' : done ? `最多叠了 ${run.depth} 层` : null}
          verdict={done && state.guess !== null ? state.guess === run.depth : null}
          bad={runaway && settled}
          width={2.3}
          choices={around(run.endless ? n : run.depth, n, 1)}
          guess={state.guess}
          live={live && compiled.ok}
          onGuess={(value) => dispatch({ type: 'guess', value })}
        />
        <group position={[RULE.x, -3.85, 0]}>
          <Block mat="paper" tint="#d8ccb0" size={[2.6, 0.62, 0.04]} />
          <Printed text={runaway && settled ? `叠到第 ${high} 层，放不下了` : done ? `印出 ${run.outputs.map(signed).join(' ')}` : moment ? `现在叠了 ${calls.length} 层` : '还没开始'} height={runaway && settled ? 0.26 : 0.36} weight={700} color={runaway ? '#8c2f1e' : INK} position={[0, 0, 0.026]} />
        </group>
      </group>
      <group position={[TOWER_X, FLOOR, 0.9]}>
        <Bench key="main" level={0} title="main" text={moment ? (moment.kind === 'return' && !calls.length ? `n = ${n}，收到 ${signed(moment.result ?? 0)}` : `n = ${n}`) : `n = ${n}`} lit={Boolean(moment) && !calls.length} fall={false} />
        {calls.map((f, i) => {
          if (i < hidden) return null;
          const top = i === calls.length - 1;
          const v = f.cells[0]?.value ?? 0;
          const got = top && moment?.kind === 'return' ? moment.result : null;
          const text = top && moment?.kind === 'call' && !worthWaiting(v, base) ? `n = ${signed(v)}，直接给 1` : (rule && worked(source, compiled, 'fact', v, got)) || `n = ${signed(v)}`;
          return <Bench key={i} level={i - hidden + 1} title={`fact(${signed(v)})`} text={text} lit={top} fall={runaway && settled} />;
        })}
        {moment?.kind === 'return' && moment.result !== null ? <Slip key={head.now} value={moment.result} level={calls.length - hidden} /> : null}
        {hidden ? <Tag text={`下面还压着 ${high - SHOWN} 层`} width={2.2} height={0.4} size={0.28} position={[0, 0.02, 0.75]} tint="#7d281d" /> : null}
      </group>
      <Bell grade={grade} position={[3.5, 3.35, 0.9]} />
      {!compiled.ok ? <Fault text={compiled.diagnostics[0].message} /> : null}
      <Desk>
        <Pieces
          pieces={PIECES}
          sockets={[socket]}
          live={live && Boolean(back?.value)}
          galley={{ onOver: (s) => setOver(Boolean(s)), release: () => setOver(false), put, spare: { id: 'rule' } as never }}
        />
        <InputKeys state={state} live={live} at={[-0.9, 0.82]} onPick={(index) => dispatch({ type: 'selectInputs', index })} />
        <Hand live={live && compiled.ok} done={Boolean(machine?.halted) || runaway} onStep={step} onRun={() => dispatch({ type: machine?.halted || runaway ? 'resetMachine' : 'run' })} />
      </Desk>
    </group>
  );
}
/** The starting condition is `n <= 1`; with another one the layer simply shows its number. */
const worthWaiting = (v: number, base: { kind: string } | undefined) => !base || v > 1;

/** One layer: its own number, and the sum it cannot finish yet. */
function Bench({ level, title, text, lit, fall }: { level: number; title: string; text: string; lit: boolean; fall: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const fresh = useRef(true);
  const y = level * RISE;
  useFrame((_, dt) => {
    const g = ref.current!;
    if (fresh.current) {
      fresh.current = false;
      g.position.set(0, y + (stageBridge.motionReduced() ? 0 : 0.9), 0);
    }
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-10 * Math.min(dt, 0.05));
    g.position.y += (y - g.position.y) * k;
    g.position.x += ((fall ? level * level * 0.035 : level % 2 ? 0.07 : -0.05) - g.position.x) * k * 0.6;
    g.rotation.z += ((fall ? -0.028 * level : 0) - g.rotation.z) * k * 0.6;
  });
  return (
    <group ref={ref}>
      <Rim on={lit} size={[4.12, 0.2, 1.14]} position={[0, 0, 0]} color={RUNNING} />
      <Block mat="walnut" tint={level ? '#8a6446' : '#5a4433'} size={[4.0, 0.13, 1.2]} position={[0, 0, 0.02]} bevel={0.03} />
      {[-1.85, 1.85].map((x) => (
        <Block key={x} mat="iron" tint="#454e4b" size={[0.11, RISE - 0.13, 0.9]} position={[x, -RISE / 2, 0]} bevel={0.02} />
      ))}
      <group position={[-1.12, 0.35, 0.3]}>
        <Block mat="enamel" tint={level ? '#2f5b4a' : '#6d2a1d'} size={[1.35, 0.46, 0.1]} bevel={0.04} />
        <Printed mono text={title} height={0.36} weight={700} color="#fbf0d8" position={[0, 0, 0.055]} />
      </group>
      <group position={[0.72, 0.35, 0.3]}>
        <Block mat="paper" tint="#d8ccb0" size={[2.15, 0.46, 0.05]} bevel={0.01} />
        <Printed text={text} height={Math.min(0.36, 2.0 / Math.max(1, [...text].reduce((s, c) => s + (c.charCodeAt(0) > 0x2fff ? 0.8 : 0.45), 0)))} weight={700} color={INK} position={[0, 0, 0.03]} />
      </group>
    </group>
  );
}

/** The answer of a finished layer slides down to the one that waited for it. */
function Slip({ value, level }: { value: number; level: number }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(stageBridge.motionReduced() ? 1 : 0);
  const text = useMemo(() => signed(value), [value]);
  useFrame((_, dt) => {
    t.current = Math.min(1, t.current + Math.min(dt, 0.05) / 0.4);
    const e = 1 - (1 - t.current) ** 3;
    ref.current!.position.set(1.55 - e * 0.1, (level + 1.45 - e * 0.65) * RISE + 0.1, 0.75);
    ref.current!.scale.setScalar(t.current < 1 ? 1 : 0.001);
  });
  return (
    <group ref={ref}>
      <Block mat="ceramic" tint="#dcae55" size={[text.length * 0.2 + 0.4, 0.46, 0.08]} bevel={0.03} />
      <Printed mono text={text} height={0.4} weight={700} color={INK} position={[0, 0, 0.05]} />
    </group>
  );
}
