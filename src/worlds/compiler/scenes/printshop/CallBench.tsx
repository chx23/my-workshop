import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { ThrowLever } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { inputsFor, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { setParamMode } from '../../levels/galley.ts';
import { partsOf, printedEitherWay, traceCalls, type CallMoment, type Cell, type Inlet, type Part } from '../framePlan.ts';
import { visitsAt } from '../trackPlan.ts';
import { Bell, Bet, Board, Desk, Fault, Hand, InputKeys, Slug, hex3, signed, usePlayhead } from './bench.tsx';
import { BOARD_Y, BOARD_Z, LEAN } from './layout.ts';
import { INK, Key, Printed, RUNNING, Rim, Tag, rodGeometry, setRod } from './parts.tsx';

const CELL_Y = -0.5;
const INLET_Y = -2.72;
const BODY = { y: -4.35, width: 3.85, height: 2.4 } as const;
const partX = (i: number, n: number) => (i - (n - 1) / 2) * 4.05;
const inletX = (i: number, n: number) => (i - (n - 1) / 2) * 1.86;
const cellX = (i: number, n: number) => (i - (n - 1) / 2) * 2.55;
const pace = (left: number) => (left > 12 ? 0.42 : 0.6);

/**
 * Two ways to hand something over. A copy is a slip of paper: the function scribbles on it and the
 * slip is thrown away. A reference is a key to the caller's own drawer: what is changed, is changed there.
 */
export function CallBench({ state, dispatch, live, grade }: { state: CompilerState; dispatch: (a: CompilerAction) => void; live: boolean; grade: GradeResult | null }) {
  const { compiled, source, machine } = state;
  const inputs = inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase);
  const run = useMemo(() => traceCalls(compiled, inputs), [compiled, inputs]);
  const parts = useMemo(() => partsOf(compiled).slice(0, 2), [compiled]);
  const ways = useMemo(() => printedEitherWay(source, compiled, inputs), [source, compiled, inputs]);
  const reached = machine ? visitsAt(run.moments, machine.instructionCount) : 0;
  const head = usePlayhead({ goal: reached, started: Boolean(machine), seconds: pace, runs: run });
  const moment = head.now ? run.moments[head.now - 1] : null;
  const done = Boolean(machine?.halted) && head.now >= reached;
  const next = run.moments[reached];
  const step = () => dispatch({ type: 'step', count: next ? Math.max(1, next.at - (machine && !machine.halted ? machine.instructionCount : 0)) : 60 });

  const main = compiled.functions.main;
  const cells: Cell[] = moment?.frames[0]?.cells.slice(0, 3) as Cell[] ?? main?.locals.filter((l) => l.kind === 'local').slice(0, 3).map((l) => ({ name: l.name, addr: -1, kind: 'local' as const, value: null })) ?? [];
  const homeOf = (name: string | null) => {
    const i = cells.findIndex((c) => c.name === name);
    return i < 0 ? 0 : cellX(i, cells.length);
  };
  const inlets = parts.flatMap((p, i) => p.inlets.map((inlet) => ({ part: p, inlet, x: partX(i, parts.length) + inletX(inlet.index, p.inlets.length) })));

  const hand = (fn: string, index: number, byRef: boolean) => dispatch({ type: 'edit', source: setParamMode(source, compiled.ast, fn, index, byRef) });
  // several hand-outs from one drawer hang one below the other
  const rowOf = (fn: string, name: string, from: string | null) => inlets.filter((i) => i.inlet.from === from).findIndex((i) => i.part.name === fn && i.inlet.name === name);

  return (
    <group userData={{ station: true }}>
      <Board />
      <group position={[0, BOARD_Y, BOARD_Z]} rotation={[-LEAN, 0, 0]}>
        <Printed text="main 的变量" height={0.28} color="#cfc3a6" position={[-3.2, 0.3, -0.1]} />
        {cells.map((c, i) => (
          <Drawer key={c.name} cell={c} x={cellX(i, cells.length)} lit={moment?.wrote === c.addr} />
        ))}
        {parts.map((p, i) => (
          <Machine key={p.name} part={p} x={partX(i, parts.length)} source={source} moment={moment} />
        ))}
        {inlets.map(({ part, inlet, x }) => (
          <Handed key={`${part.name}/${inlet.name}/${inlet.byRef}`} part={part} inlet={inlet} x={x} home={homeOf(inlet.from)} row={rowOf(part.name, inlet.name, inlet.from)} moments={run.moments} now={head.now} given={cells.find((c) => c.name === inlet.from)?.value ?? null} />
        ))}
        {ways ? (
          <Bet
            position={[-0.7, -6.02, 0.1]}
            question="猜：会印出什么？"
            answer={done ? `印出 ${run.outputs.map(signed).join(' ')}` : null}
            verdict={done && state.guess !== null ? ways.choices[state.guess] === ways.right : null}
            choices={ways.choices.map((text, value) => ({ value, text: text.replace(/-/g, '−') }))}
            guess={state.guess}
            live={live}
            keyWidth={1.04}
            onGuess={(value) => dispatch({ type: 'guess', value })}
          />
        ) : null}
      </group>
      <Bell grade={grade} position={[3.72, 6.3, 0.2]} />
      {!compiled.ok ? <Fault text={compiled.diagnostics[0].message} /> : null}
      <Desk tray={false}>
        {inlets.map(({ part, inlet }, i) => (
          <group key={`${part.name}/${inlet.name}`} position={[-3.05 + i * 1.2, 0, 0]}>
            <Block mat="blackSteel" tint="#161c1b" size={[1.12, 0.05, 1.36]} position={[0, 0.0, -0.12]} cast={false} />
            <Printed mono text={inlet.name} height={0.32} weight={700} color="#f0e2c2" position={[0, 0.04, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
            <ThrowLever position={[0, 0.02, -0.12]} length={0.62} on={inlet.byRef} color={inlet.byRef ? '#c69a45' : '#d8ccb0'} disabled={!live} onThrow={(on) => hand(part.name, inlet.index, on)} />
            <Key text={inlet.byRef ? '给钥匙' : '给复印件'} width={1.06} height={0.4} size={0.26} on={inlet.byRef} lit="#6d4d12" color={inlet.byRef ? '#ffcf74' : '#e9dfc6'} position={[0, 0.05, 0.37]} rotation={[-Math.PI / 2, 0, 0]} disabled={!live} onPress={() => hand(part.name, inlet.index, !inlet.byRef)} />
          </group>
        ))}
        <InputKeys state={state} live={live} at={[-1.3, 0.82]} onPick={(index) => dispatch({ type: 'selectInputs', index })} />
        <Hand live={live && compiled.ok} done={Boolean(machine?.halted)} onStep={step} onRun={() => dispatch({ type: machine?.halted ? 'resetMachine' : 'run' })} />
      </Desk>
    </group>
  );
}

/** A variable of `main`: a drawer with its number in the window and its address on the plate. */
function Drawer({ cell, x, lit }: { cell: Cell; x: number; lit: boolean }) {
  return (
    <group position={[x, CELL_Y, 0]}>
      <Rim on={lit} size={[2.18, 1.06, 0.2]} position={[0, 0, -0.03]} color={RUNNING} />
      <Block mat="walnut" tint="#7a5a41" size={[2.08, 0.96, 0.26]} bevel={0.05} />
      <Printed mono text={cell.name} height={0.42} weight={700} color="#f6e9cc" position={[-0.55, 0.12, 0.135]} />
      <Printed mono text={cell.addr >= 0 ? hex3(cell.addr) : '···'} height={0.27} weight={700} color="#e3a878" position={[-0.55, -0.27, 0.135]} />
      <Block mat="plastic" tint="#0f1413" size={[0.92, 0.66, 0.04]} position={[0.45, 0, 0.12]} bevel={0.03} cast={false} />
      <Printed mono text={cell.value === null ? '·' : signed(cell.value)} height={0.56} weight={700} color="#8fe9cf" position={[0.45, 0, 0.145]} />
    </group>
  );
}

/** A function: inlets on top, its own lines inside, its own variables in small windows. */
function Machine({ part, x, source, moment }: { part: Part; x: number; source: string; moment: CallMoment | null }) {
  const frame = moment?.frames.find((f) => f.fn === part.name);
  const lines = part.fn.body.statements.filter((s) => s.kind !== 'ReturnStmt').slice(0, 4);
  const locals = frame?.cells.filter((c) => c.kind === 'local') ?? [];
  return (
    <group position={[x, 0, 0]}>
      <Rim on={Boolean(frame)} size={[BODY.width + 0.1, BODY.height + 0.1, 0.3]} position={[0, BODY.y, -0.05]} color="#3f8f78" />
      <Block mat="iron" tint={frame ? '#4a5552' : '#363f3d'} size={[BODY.width, BODY.height, 0.4]} position={[0, BODY.y, 0]} bevel={0.09} />
      {part.inlets.map((i) => (
        <Block key={i.name} mat="blackSteel" tint="#101514" size={[1.72, 0.62, 0.1]} position={[inletX(i.index, part.inlets.length), INLET_Y, -0.08]} bevel={0.04} />
      ))}
      <Tag text={part.name} width={part.name.length * 0.2 + 0.5} height={0.38} size={0.32} position={[-BODY.width / 2 + part.name.length * 0.1 + 0.4, BODY.y + 0.9, 0.22]} tint="#6d2a1d" />
      {lines.map((s, i) => {
        const on = Boolean(frame && moment && moment.offset >= s.span.start && moment.offset < s.span.end);
        return (
          <group key={s.nodeId} position={[-0.05, BODY.y + 0.36 - i * 0.54, 0.24]}>
            <Slug text={source.slice(s.span.start, s.span.end).replace(/\s+/g, ' ')} width={3.55} rim={on ? RUNNING : null} limit={24} />
          </group>
        );
      })}
      {locals.slice(0, 1).map((c) => (
        <group key={c.name} position={[1.5, BODY.y + 0.9, 0.2]}>
          <Block mat="plastic" tint="#0f1413" size={[0.72, 0.4, 0.05]} bevel={0.02} cast={false} />
          <Printed mono text={`${c.name} ${c.value === null ? '·' : signed(c.value)}`} height={0.32} weight={700} color="#8fe9cf" position={[0, 0, 0.03]} />
        </group>
      ))}
    </group>
  );
}

/** What is handed over: a slip that ends in the bin, or a key that keeps hold of the drawer. */
function Handed({ part, inlet, x, home, moments, now, given, row }: { part: Part; inlet: Inlet; x: number; home: number; moments: readonly CallMoment[]; now: number; given: number | null; row: number }) {
  const ref = useRef<THREE.Group>(null);
  const rod = useRef<THREE.Mesh>(null);
  const moment = now ? moments[now - 1] : null;
  const cell = moment?.frames.find((f) => f.fn === part.name)?.cells.find((c) => c.name === inlet.name);
  const over = !cell && moments.slice(0, now).some((m) => m.kind === 'return' && m.fn === part.name);
  const last = useRef<number | null>(null);
  if (cell) last.current = cell.value;
  const spot = cell ? 'in' : over && !inlet.byRef ? 'gone' : 'home';
  const goal = useMemo(() => new THREE.Vector3(), []);
  const ends = useMemo(() => [new THREE.Vector3(), new THREE.Vector3()] as const, []);
  const fresh = useRef(true);
  useFrame((_, dt) => {
    const g = ref.current!;
    if (spot === 'in') goal.set(x, INLET_Y, 0.12);
    else if (spot === 'gone') goal.set(x, -6.6, 1.2);
    else goal.set(home, CELL_Y - 0.78 - row * 0.5, 0.1);
    const k = fresh.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-7 * Math.min(dt, 0.05));
    fresh.current = false;
    g.position.lerp(goal, k);
    const size = spot === 'in' ? 1 : spot === 'gone' ? 0 : 0.84;
    g.scale.setScalar(Math.max(0.001, g.scale.x + (size - g.scale.x) * k));
    if (rod.current) {
      ends[0].set(g.position.x, g.position.y + 0.2 * g.scale.x, 0.02);
      ends[1].set(home + (row - 0.5) * 0.3, CELL_Y - 0.42, 0.02);
      setRod(rod.current, ends[0], ends[1]);
    }
  });
  const used = moment?.through === inlet.name && Boolean(cell);
  const wrote = Boolean(cell && moment?.wrote === cell.addr);
  const shown = cell ? cell.value : given ?? last.current;
  return (
    <>
      {inlet.byRef ? <mesh ref={rod} geometry={rodGeometry} material={used ? lit : material('brass')} castShadow /> : null}
      <group ref={ref} scale={0.84}>
        {inlet.byRef ? (
          <>
            <Rim on={used} size={[1.78, 0.6, 0.14]} position={[0, 0, -0.03]} color={RUNNING} />
            <mesh position={[-0.62, 0, 0.02]} material={material('brass')} castShadow>
              <torusGeometry args={[0.17, 0.055, 12, 28]} />
            </mesh>
            <Block mat="ceramic" tint="#b98d3c" size={[1.28, 0.46, 0.14]} position={[0.2, 0, 0]} bevel={0.05} />
            <Printed mono text={`${inlet.name}→${cell ? hex3(cell.value ?? 0) : inlet.from ?? '?'}`} height={Math.min(0.36, 1.24 / ((inlet.name.length + 2 + (cell ? 3 : (inlet.from ?? '?').length)) * 0.445))} weight={700} color={INK} position={[0.2, 0, 0.075]} />
          </>
        ) : (
          <>
            <Rim on={wrote} size={[1.78, 0.56, 0.08]} position={[0, 0, -0.02]} color={RUNNING} />
            <Block mat="paper" tint="#d8ccb0" size={[1.68, 0.48, 0.05]} bevel={0.01} />
            <Printed mono text={`${inlet.name} = ${shown === null ? '·' : signed(shown)}`} height={Math.min(0.38, 1.62 / ((inlet.name.length + 3 + String(shown ?? '·').length) * 0.445))} weight={700} color={INK} position={[0, 0, 0.03]} />
          </>
        )}
      </group>
    </>
  );
}
const lit = new THREE.MeshBasicMaterial({ color: RUNNING, toneMapped: false });
