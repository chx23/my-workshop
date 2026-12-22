import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult, LevelViewProps } from '../../../../platform/contracts.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { focusRound } from '../../levels/common.ts';
import { createN01State, type N01LevelState } from '../../levels/N01.runtime.ts';
import { createN02State, foldSeparates, foldSum, type N02LevelState } from '../../levels/N02.runtime.ts';
import { N03_GUESSES, createN03State, edgeMask, n03Params, type N03Action, type N03LevelState } from '../../levels/N03.runtime.ts';
import { BOWL_BUDGET, BOWL_TARGET, N04_GUESSES, bowlTrail, createN04State, type N04Action, type N04LevelState } from '../../levels/N04.runtime.ts';
import type { MpNeuronParams } from '../../levels/neuralLevels.ts';
import { lineLoss } from '../../engine/descent.ts';
import { Shell } from '../observatory/Shell.tsx';
import { marble, slab } from '../observatory/marble.ts';
import { Console, GuessRow } from '../observatory/parts.tsx';
import { Basin } from './Basin.tsx';
import { Bed } from './Bed.tsx';
import { FoldMachine } from './FoldMachine.tsx';
import { BENCH, PITCH, STATIONS } from './layout.ts';
import { Net } from './Net.tsx';
import { Pane } from './Pane.tsx';
import { PaneMachine } from './PaneMachine.tsx';
import { cutSheet, foldRange, foldSheet, learnedSheet, netOf, wiredSheet } from './surfaces.ts';
import { WireMachine } from './WireMachine.tsx';

const IDLE = () => undefined;
/** Where the travelling board stops at each station. */
const STOPS = [
  [0, 0.4],
  [-3.3, 1.35],
  [3.9, 0.4],
  [3.9, 0.2],
] as const;
const ENCORE = ['一刀：差一颗', '折起来', '两刀夹住', '自己练成'].map((label) => ({ label, state: 'done' as const }));

export function MarbleScene(props: LevelViewProps<any, any>) {
  const { chapter, autoPlaying, phase, dispatch, grade } = props;
  const { index, acts, closing, handingOver } = chapter;
  const a = useMemo(() => (acts[0]?.state as N01LevelState | undefined) ?? createN01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as N02LevelState | undefined) ?? createN02State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as N03LevelState | undefined) ?? createN03State(), [acts]);
  const d = useMemo(() => (acts[3]?.state as N04LevelState | undefined) ?? createN04State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const at = (i: number) => ({ live: live && index === i && !closing, dispatch: index === i ? dispatch : IDLE, grade: index === i ? grade : null });
  const [sweep, setSweep] = useState<MpNeuronParams | null>(null);
  // at the end the same board can be laid through all four machines again
  const [encore, setEncore] = useState(3);
  const show = closing ? encore : index;
  const shown = useMemo(() => {
    if (sweep) return { ...a, activeGate: 'XOR' as const, params: { ...a.params, XOR: sweep } };
    return closing ? { ...a, activeGate: 'XOR' as const } : a;
  }, [a, sweep, closing]);
  const sheet = useMemo(() => {
    if (show === 0) return cutSheet(shown);
    if (show === 1) return foldSheet(b);
    if (show === 2) return wiredSheet(c);
    return learnedSheet(d);
  }, [show, shown, b, c, d]);
  const net = closing || d.round === 1;
  return (
    <group>
      <Room />
      <group position={[STATIONS[0], 0, 0]}>
        <PaneMachine state={a} {...at(0)} onSweep={setSweep} />
      </group>
      <group position={[STATIONS[1], 0, 0]}>
        <FoldMachine state={b} {...at(1)} />
      </group>
      <group position={[STATIONS[2], 0, 0]}>
        <WireMachine state={c} {...at(2)} />
        <Guess at={[-4.0, 0, 5.8]} question="先猜：两刀够分开异或吗" options={N03_GUESSES} value={c.guess} right={wiredSheet(c).balls.every((q) => q.says === q.target) ? 'enough' : null} live={at(2).live} onPick={(guess) => (at(2).dispatch as (x: N03Action) => void)({ type: 'setGuess', guess })} />
      </group>
      <group position={[STATIONS[3], 0, 0]}>
        {net ? <Net state={d} live={(live && index === 3) || closing} dispatch={closing ? IDLE : at(3).dispatch} /> : <Basin state={d} {...at(3)} />}
        {closing ? (
          <CardBoard position={[6.2, 0.05, 5.2]} rotation={[-0.5, -0.12, 0]} live value={encore} onPick={setEncore} cards={ENCORE} />
        ) : (
          <>
            <Rounds state={d} grade={at(3).grade} live={at(3).live} dispatch={at(3).dispatch} />
            {net ? null : <Guess at={[7.5, 0, 5.8]} question="学习率调到最大会怎样" options={N04_GUESSES} value={d.guess} right={d.divergedLr === null ? null : 'out'} live={at(3).live} onPick={(guess) => (at(3).dispatch as (x: N04Action) => void)({ type: 'setGuess', guess })} />}
          </>
        )}
      </group>
      <Carriage station={index}>
        <Bed {...sheet}>
          {show === 0 ? <Pane params={shown.params[shown.activeGate]} live={at(0).live && !sweep} onChange={closing ? undefined : (params) => dispatch({ type: 'setPane', gate: a.activeGate, params })} /> : null}
          {show === 1 ? <Level state={b} /> : null}
          {show === 2 ? <TwoCuts state={c} /> : null}
          {show === 3 && net ? <OwnCuts state={d} /> : null}
        </Bed>
      </Carriage>
    </group>
  );
}

/** Rolls the board along two brass rails, with the weight of a stone slab. */
function Carriage({ station, children }: { station: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(STATIONS[station] + STOPS[station][0], 26, 9.4);
  const z = useSpring(STOPS[station][1], 40, 12);
  useFrame(() => ref.current!.position.set(x.current, 0, z.current));
  return <group ref={ref}>{children}</group>;
}

/** The output neuron's own cut through the folded sheet: a level pane. It helps only once there is a fold. */
function Level({ state }: { state: N02LevelState }) {
  const [lo, hi] = foldRange(state.fold);
  const odd = foldSum(state.fold, 0, 1);
  const even = foldSum(state.fold, 0, 0);
  const goal = foldSeparates(state.fold) ? ((odd + even) / 2 - lo) / (hi - lo) : 0.5;
  const y = useSpring(0.42 + 0.12 + goal * 1.7 + 0.3, 60, 14);
  const ref = useRef<THREE.Group>(null);
  useFrame(() => void (ref.current!.position.y = y.current));
  const w = PITCH * 1.5 + 0.7;
  return (
    <group ref={ref}>
      <mesh material={material('glass', '#cfe6f2')} renderOrder={3}>
        <boxGeometry args={[w, 0.05, w]} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <Block mat="brass" size={[w + 0.1, 0.09, 0.09]} position={[0, 0, (s * w) / 2]} bevel={0.02} />
          <Block mat="brass" size={[0.09, 0.09, w + 0.1]} position={[(s * w) / 2, 0, 0]} bevel={0.02} />
        </group>
      ))}
    </group>
  );
}

/** Each hidden neuron is a pane of the first act again; both stand on the board at once. */
function TwoCuts({ state }: { state: N03LevelState }) {
  const p = n03Params(state);
  const mask = edgeMask(state);
  return (
    <>
      {p.wIn.map((w, h) => {
        const on = (i: number) => (mask.has(`x${i}->h${h}`) ? w[i] : 0);
        return <Pane key={h} tall={0.95} params={{ w1: on(0), w2: on(1), b: p.bHidden[h] }} />;
      })}
    </>
  );
}

function OwnCuts({ state }: { state: N04LevelState }) {
  const p = netOf(state).params;
  return (
    <>
      {p.wIn.map((w, h) => (
        <Pane key={h} tall={0.7} length={6.1} params={{ w1: w[0], w2: w[1], b: p.bHidden[h] }} />
      ))}
    </>
  );
}

function Guess<T extends string>({ at, question, options, value, right, live, onPick }: { at: readonly [number, number, number]; question: string; options: readonly { readonly value: T; readonly label: string }[]; value: T | null; right: T | null; live: boolean; onPick: (v: T) => void }) {
  return (
    <Console position={at} width={4.4} depth={1.7} lean={0.5}>
      <GuessRow position={[0, 0, 0.02]} align="center" height={0.33} question={question} options={options} value={value} right={right} disabled={!live} onPick={onPick} />
    </Console>
  );
}

function Rounds({ state, grade, live, dispatch }: { state: N04LevelState; grade: GradeResult | null; live: boolean; dispatch: (a: N04Action) => void }) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const trail = bowlTrail(state);
  const down = state.bowlLrs.length > 0 && state.bowlLrs.length <= BOWL_BUDGET && lineLoss(trail[trail.length - 1]) < BOWL_TARGET;
  const done = [down && state.divergedLr !== null, state.segments.length > 0];
  return (
    <CardBoard
      position={[8.6, 0.05, 2.5]}
      rotation={[-0.5, -0.2, 0]}
      live={live}
      value={state.round}
      onPick={(index) => (sfx('press'), dispatch({ type: 'selectRound', index }))}
      cards={['石盆里的球', '自己练的网'].map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))}
    />
  );
}

const SLABS = STATIONS.map((_, i) => slab((BENCH.x1 - BENCH.x0) / 4 - 0.03, 0.4, BENCH.z1 - BENCH.z0, i * 0.31));

function Room() {
  const w = BENCH.x1 - BENCH.x0;
  const mid = (BENCH.x0 + BENCH.x1) / 2;
  const z = (BENCH.z0 + BENCH.z1) / 2;
  const d = BENCH.z1 - BENCH.z0;
  return (
    <group>
      <Shell x0={-34} x1={112} windows={STATIONS.flatMap((s) => [s - 12.4, s + 1.9, s + 14.0])} />
      {SLABS.map((g, i) => (
        <mesh key={i} geometry={g} position={[BENCH.x0 + (i + 0.5) * (w / 4), -0.2, z]} material={marble()} receiveShadow castShadow />
      ))}
      <Block mat="walnut" tint="#a98362" size={[w - 0.6, 0.5, d - 0.8]} position={[mid, -0.65, z]} bevel={0.06} />
      <Block mat="brass" size={[w + 0.04, 0.08, 0.06]} position={[mid, -0.36, BENCH.z1 + 0.02]} cast={false} />
      {[-1.6, 2.6].map((r) => (
        <Block key={r} mat="brass" size={[w - 1, 0.04, 0.12]} position={[mid, 0.02, r]} bevel={0.01} cast={false} />
      ))}
    </group>
  );
}
