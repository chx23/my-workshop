import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { bestUcbChild, recommendedMove, ucb1 } from '../../engine/search/mcts.ts';
import { boardKey, manhattan, neighbors, type Board } from '../../engine/search/puzzle.ts';
import { bestMoves, play, result, CELL_NAMES } from '../../engine/search/tictactoe.ts';
import { focusRound } from '../../levels/common.ts';
import { BFS_PICKS, DFS_PICKS, I01_ROUNDS, RUN_BUDGET, createI01State, type I01Action, type I01State } from '../../levels/I01.runtime.ts';
import { BIAS_ZH, HEURISTICS, HEURISTIC_KEY, I02_GUESSES, I02_PUZZLE, I02_ROUNDS, MODES, MODE_KEY, SCORE_BOARDS, createI02State, lastRun, runConfig, seenFewest, type I02Action, type I02State } from '../../levels/I02.runtime.ts';
import { DOUBTED, I03_GUESSES, I03_POSITION, I03_ROUNDS, ITERATION_OPTIONS, MANUAL_ITERATIONS, PHASE_ZH, createI03State, manualIterations, mctsRun, seenEnough, type I03Action, type I03State } from '../../levels/I03.runtime.ts';
import { Shell } from '../observatory/Shell.tsx';
import { Console, GuessRow, KeyRow, Plate, Thumbwheel } from '../observatory/parts.tsx';
import { GameTray } from './Game.tsx';
import { CONSOLE, HUB, TRAY_X, TRAY_Z, arcsFor } from './layout.ts';
import { Plaque } from './Plaques.tsx';
import { HAND_ARCS, HAND_DEPTH, PLAQUES, SAMPLED_ARCS, blindRun, boardNumber, canopy, canopyGrowth, deepest, estimateReady, guidedCourse, guidedGrowth, lastGuided, manualGrowth, runGrowth, sampledGrowth, sampledTree, type Growth } from './plant.ts';
import { PuzzleTray } from './Tray.tsx';
import { Tree } from './Tree.tsx';
import { treeRoute, useWalk } from './useWalk.ts';
import { Buckets, Wheel } from './Wheel.tsx';

const IDLE = () => undefined;
const LEAN = -1.1;

/** A tree of puzzle positions, as the trays and the buckets need it. */
interface Orchard {
  readonly live: Growth;
  readonly dry?: Growth;
  readonly depth: number;
  readonly states: readonly { readonly board: Board; readonly key: string; readonly parent: number | null; readonly depth: number }[];
  /** Where the real puzzle stands unless the player moves it. */
  readonly rest: number;
}

export function GardenScene(props: LevelViewProps<any, any>) {
  const { index, acts, closing } = props.chapter;
  const a = useMemo(() => (acts[0]?.state as I01State | undefined) ?? createI01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as I02State | undefined) ?? createI02State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as I03State | undefined) ?? createI03State(), [acts]);
  const [encore, setEncore] = useState(2);
  const show = closing ? encore : index;
  const buckets = carriedAs(props.chapter.carried, 'buckets')?.buckets.length ?? 7;
  return (
    <group>
      <Room />
      {show === 2 ? (
        <Sampling {...props} a={a} b={b} c={c} buckets={buckets} />
      ) : (
        <Searching {...props} a={a} b={b} act={show} buckets={buckets} />
      )}
      {closing ? (
        <CardBoard
          position={[6.1, 3.0, -0.4]}
          rotation={[-0.12, -0.12, 0]}
          live
          value={encore}
          onPick={setEncore}
          cards={[
            { label: '一层层铺满', state: 'done' },
            { label: '顺着估计走', state: 'done' },
            { label: '抽样长粗', state: 'done' },
          ]}
        />
      ) : null}
    </group>
  );
}

interface Mine {
  readonly a: I01State;
  readonly b: I02State;
  readonly buckets: number;
}

const isLive = ({ autoPlaying, phase, chapter }: LevelViewProps<any, any>) => !autoPlaying && phase !== 'intro' && phase !== 'grading' && !chapter.handingOver;

function plantOrchard(act: number, a: I01State, b: I02State, closing: boolean): Orchard {
  if (act === 0 && !closing && a.round < 2) {
    const g = manualGrowth(a, a.round === 0 ? 'bfs' : 'dfs');
    const picks = a.round === 0 ? a.bfsPicks : a.dfsPicks;
    return { live: g, depth: HAND_DEPTH[a.round === 0 ? 'bfs' : 'dfs'], states: g.search, rest: picks.length ? picks[picks.length - 1] : 0 };
  }
  if (act === 0) {
    const run = blindRun(a) ?? (closing ? canopy('course').run : null);
    if (!run) {
      const g = manualGrowth(createI01State(), 'bfs');
      return { live: { ...g, seed: 'seedling' }, depth: 6, states: g.search, rest: 0 };
    }
    return { live: runGrowth(run, `run-${a.runId}-${a.ran?.strategy}-${a.ran?.depthLimit}`), depth: deepest(run.nodes), states: run.nodes, rest: run.goalId ?? 0 };
  }
  if (b.round === 0 && !closing) {
    const guided = guidedCourse();
    const dry = canopyGrowth('course', 6, true);
    if (!estimateReady(b)) return { live: { ...dry, twigs: dry.twigs.slice(0, 1), nodes: dry.nodes.slice(0, 1), seed: 'waiting' }, dry, depth: 6, states: canopy('course').run.nodes, rest: 0 };
    return { live: guidedGrowth(guided, 'course', 6, 'guided-course'), dry, depth: 6, states: guided.nodes, rest: guided.goalId ?? 0 };
  }
  const last = lastRun(b);
  const guided = lastGuided(b);
  const blind = b.runs.some((r) => r.heuristic === 'none');
  if (!last) {
    const g = manualGrowth(createI01State(), 'bfs');
    return { live: { ...g, seed: 'seedling-hard' }, depth: 12, states: [{ board: I02_PUZZLE, key: boardKey(I02_PUZZLE), parent: null, depth: 0 }], rest: 0 };
  }
  if (!guided) {
    const run = canopy('hard').run;
    return { live: canopyGrowth('hard', 12, false), depth: 12, states: run.nodes, rest: run.goalId ?? 0 };
  }
  const run = runConfig(guided);
  const depth = Math.max(12, deepest(run.nodes));
  return {
    live: guidedGrowth(run, 'hard', depth, `guided-${b.runs.length}-${guided.heuristic}-${guided.mode}-${guided.bias ?? ''}`),
    dry: blind ? canopyGrowth('hard', depth, true) : undefined,
    depth,
    states: run.nodes,
    rest: run.goalId ?? 0,
  };
}

/** Acts one and two: sliding puzzles in front, their search tree on the wheel. */
function Searching(props: LevelViewProps<any, any> & Mine & { act: number }) {
  const { a, b, act, dispatch, chapter, grade, buckets } = props;
  const live = isLive(props);
  const send = (chapter.closing ? IDLE : dispatch) as (x: I01Action | I02Action) => void;
  const orchard = useMemo(() => plantOrchard(act, a, b, chapter.closing), [act, a, b, chapter.closing]);
  const { live: growth, dry, states } = orchard;
  const radii = useMemo(() => arcsFor(orchard.depth), [orchard.depth]);
  const hand = act === 0 && a.round < 2 && !chapter.closing ? (a.round === 0 ? 'bfs' : 'dfs') : null;
  const picks = hand === 'bfs' ? a.bfsPicks : hand === 'dfs' ? a.dfsPicks : [];

  // what the player put on the real puzzle; forgotten when another tree grows
  const turn = `${growth.seed}:${picks.length}`;
  const [held, setHeld] = useState<{ turn: string; board: Board; stray: boolean } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const mine = held && held.turn === turn ? held : null;
  const at = mine ? states.findIndex((n) => n.key === boardKey(mine.board)) : orchard.rest;
  const before = useRef<{ seed: string; id: number }>({ seed: growth.seed, id: 0 });
  const route = useMemo(() => {
    if (at < 0) return [mine!.board];
    const from = before.current.seed === growth.seed && before.current.id < states.length && before.current.id >= 0 ? before.current.id : 0;
    before.current = { seed: growth.seed, id: at };
    return treeRoute(states.map((n) => n.parent), from, at).map((i) => states[i].board);
    // `at` and the tree decide the way; a stray board is a way of one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, growth.seed, mine?.board]);
  const grown = growth.nodes.length > PLAQUES && !mine ? growth.nodes.length / growth.pace + 0.4 : 0;
  const board = useWalk(route, `${growth.seed}:${at}:${at < 0 ? boardKey(mine!.board) : ''}`, grown);

  const push = (tile: number) => {
    const next = neighbors(board).find((n) => n.move.tile === tile);
    if (!next) return;
    const known = states.some((n) => n.key === boardKey(next.board));
    const need = hand === 'bfs' ? BFS_PICKS : DFS_PICKS;
    // pushing on from a position that is still open means trying everything it allows
    if (!known && hand && at >= 0 && states[at] && !('expandedAt' in states[at] && (states[at] as { expandedAt: number | null }).expandedAt !== null) && picks.length < need) {
      setHeld({ turn: `${growth.seed}:${picks.length + 1}`, board: next.board, stray: false });
      send({ type: 'expand', mode: hand, id: at });
      return;
    }
    setHeld({ turn, board: next.board, stray: !known });
  };
  const pick = (id: number) => {
    if (id >= states.length) return;
    const open = hand && (states[id] as { expandedAt?: number | null }).expandedAt === null;
    if (open && live && picks.length < (hand === 'bfs' ? BFS_PICKS : DFS_PICKS)) return send({ type: 'expand', mode: hand, id });
    setHeld({ turn, board: states[id].board, stray: false });
  };

  const keys = useMemo(() => states.slice(0, growth.nodes.length).map((n) => boardNumber(n.board)), [states, growth]);
  const round = act === 0 ? a.round : b.round;
  const main = act === 0 ? 1 : b.round === 0 && !chapter.closing ? -1 : 2;
  const score = act === 1 && b.round === 0 && !chapter.closing;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const spots: readonly Spot[] = [0, 1, 2].map((i) => ({ at: [TRAY_X[i], 0, TRAY_Z], lean: main === i || score ? LEAN : -1.5 }));
  return (
    <group>
      <group position={[...HUB]}>
        <Wheel radii={radii} />
        {dry ? <Tree twigs={dry.twigs} seed={dry.seed} pace={4000} /> : null}
        <Tree twigs={growth.twigs} seed={growth.seed} pace={growth.pace} z={0.06} onPick={pick} onHover={setOver} reach={growth.nodes.length <= PLAQUES ? 0.42 : 0.2}>
          {(pose) =>
            growth.tones
              ? growth.tones.map((tone, i) => <Plaque key={i} pose={pose} id={i} size={growth.twigs[i].size} tone={i === at ? 'path' : tone} board={states[i].board} />)
              : null
          }
        </Tree>
        <Cursor growth={growth} id={at} over={over} />
      </group>
      <Shelf keys={keys} buckets={buckets} hot={at >= 0 && states[at] ? boardNumber(states[at].board) % buckets : null} />
      {SCORE_BOARDS.map((start, i) => (
        <Stand key={i} spot={spots[i]}>
          <PuzzleTray
            board={i === main ? board : start}
            live={live && (i === main || score)}
            inspected={score && b.tile?.board === i ? b.tile.index : undefined}
            onPush={i === main ? push : undefined}
            onTile={score ? (slot) => send({ type: 'inspectTile', board: i, index: slot }) : undefined}
          />
          {i === main && mine?.stray ? <Plate position={[0, -1.86, 0.3]} text="树上还没有这个局面" /> : null}
        </Stand>
      ))}
      {score
        ? SCORE_BOARDS.map((s, i) => (
            <group key={i} position={[TRAY_X[i], 0.36, TRAY_Z + 2.15]} rotation={[-0.95, 0, 0]} scale={0.9}>
              <Thumbwheel
                position={[0.75, 0, 0]}
                value={b.scores[i]}
                tone={b.scores[i] === null ? undefined : b.scores[i] === manhattan(s) ? 'good' : undefined}
                disabled={!live}
                onChange={(value) => send({ type: 'setScore', index: i, value })}
              />
              <Plate position={[-0.55, 0, 0]} text="还差几格" height={0.32} />
            </group>
          ))
        : null}
      <Stand spot={{ at: [10.3, 0, 3.2], lean: -1.5 }}>
        <GameTray board={I03_POSITION} live={false} onCell={IDLE} />
      </Stand>
      <Counters act={act} orchard={orchard} b={b} hand={hand} picks={picks.length} closing={chapter.closing} />
      {!chapter.closing ? (
        <>
          <CardBoard
            position={[6.0, 3.05, -0.4]}
            rotation={[-0.1, -0.1, 0]}
            live={live}
            value={round}
            onPick={(i) => send({ type: 'selectRound', index: i })}
            cards={
              act === 0
                ? I01_ROUNDS.map((label, i) => ({ label: ['宽度优先', '深度优先', '60 个以内'][i] ?? label, state: failed === i ? 'fail' : [a.bfsPicks.length >= BFS_PICKS, a.dfsPicks.length >= DFS_PICKS, a.ran !== null][i] ? 'done' : 'todo' }))
                : I02_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : [b.scores.every((v, k) => v === manhattan(SCORE_BOARDS[k])), b.runs.length > 0][i] ? 'done' : 'todo' }))
            }
          />
          {act === 0 ? <BlindDesk state={a} live={live} send={send} /> : b.round === 1 ? <GuidedDesk state={b} live={live} send={send} /> : null}
        </>
      ) : null}
    </group>
  );
}

function BlindDesk({ state, live, send }: { state: I01State; live: boolean; send: (a: I01Action) => void }) {
  if (state.round < 2) {
    const mode = state.round === 0 ? 'bfs' : 'dfs';
    const picks = mode === 'bfs' ? state.bfsPicks : state.dfsPicks;
    return (
      <Console position={[...CONSOLE]} width={2.9} depth={1.6} lean={0.5}>
        <PushButton position={[-0.75, 0.03, 0]} radius={0.34} color="#d9662b" disabled={!live || picks.length === 0} onPress={() => send({ type: 'undo', mode })} />
        <Engraving text="撤回一步" height={0.31} color="#f2dcaa" position={[0.42, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </Console>
    );
  }
  return (
    <Console position={[...CONSOLE]} width={3.9} depth={2.8} lean={0.66}>
      <KeyRow position={[-1.75, 0.03, -0.85]} height={0.31} value={state.strategy} disabled={!live} onPick={(strategy) => send({ type: 'setStrategy', strategy })} options={[{ value: 'bfs', label: '宽度优先' }, { value: 'dfs', label: '深度优先' }]} />
      <group visible={state.strategy === 'dfs'}>
        <Slider position={[-0.15, 0.03, 0.02]} length={2.6} steps={12} value={(state.depthLimit - 1) / 11} disabled={!live || state.strategy !== 'dfs'} onChange={(v) => send({ type: 'setDepthLimit', limit: Math.round(v * 11) + 1 })} />
      </group>
      <Engraving text={state.strategy === 'dfs' ? `最深 ${state.depthLimit} 层` : '不用限深'} height={0.29} color="#f2dcaa" align="left" position={[-1.62, 0.03, 0.82]} rotation={[-Math.PI / 2, 0, 0]} />
      <PushButton position={[0.62, 0.03, 0.85]} radius={0.3} color="#5fae5a" disabled={!live} onPress={() => send({ type: 'run' })} />
      <Engraving text="开始搜" height={0.29} color="#f2dcaa" align="left" position={[0.98, 0.03, 0.85]} rotation={[-Math.PI / 2, 0, 0]} />
    </Console>
  );
}

function GuidedDesk({ state, live, send }: { state: I02State; live: boolean; send: (a: I02Action) => void }) {
  const on = state.heuristic !== 'none';
  return (
    <Console position={[CONSOLE[0] + 0.24, 0, CONSOLE[2] + 0.2]} width={4.7} depth={4.1} lean={0.7}>
      <GuessRow position={[-2.1, 0.03, -1.1]} question="先猜：最省要翻看多少个局面" options={I02_GUESSES} value={state.guess} right={seenFewest(state)} disabled={!live} onPick={(guess) => send({ type: 'setGuess', guess })} />
      <KeyRow position={[-2.1, 0.03, -0.13]} height={0.305} gap={0.06} value={state.heuristic} disabled={!live} onPick={(heuristic) => send({ type: 'setHeuristic', heuristic })} options={HEURISTICS.map((h) => ({ value: h, label: HEURISTIC_KEY[h] }))} />
      <KeyRow position={[-2.1, 0.03, 0.62]} height={0.305} gap={0.06} value={on ? state.mode : null} disabled={!live || !on} onPick={(mode) => send({ type: 'setMode', mode })} options={MODES.map((m) => ({ value: m, label: MODE_KEY[m] }))} />
      <KeyRow position={[-2.1, 0.03, 1.37]} height={0.305} gap={0.06} value={on ? state.bias : null} disabled={!live || !on} onPick={(bias) => send({ type: 'setBias', bias })} options={(['honest', 'triple', 'astray'] as const).map((v) => ({ value: v, label: BIAS_ZH[v], tone: v === 'honest' ? undefined : 'bad' }))} />
      <PushButton position={[1.6, 0.03, 0.35]} radius={0.32} color="#5fae5a" disabled={!live} onPress={() => send({ type: 'run' })} />
      <Engraving text="开始搜" height={0.31} color="#f2dcaa" position={[1.6, 0.03, 0.98]} rotation={[-Math.PI / 2, 0, 0]} />
    </Console>
  );
}

/** Two counters side by side: what the blind search cost, and what the guided one costs. */
function Counters({ act, orchard, b, hand, picks, closing }: { act: number; orchard: Orchard; b: I02State; hand: 'bfs' | 'dfs' | null; picks: number; closing: boolean }) {
  const text = (title: string, n: number | string, tail: string, color: string) => [
    { text: title, size: 0.3, color: '#cdb98c' },
    { text: String(n), size: 0.62, color },
    { text: tail, size: 0.3, color: '#cdb98c' },
  ];
  const steps = (path: readonly unknown[]) => (path.length ? `${path.length - 1} 步到终点` : '没有找到');
  if (act === 0) {
    const need = hand === 'bfs' ? BFS_PICKS : DFS_PICKS;
    const run = orchard.states as readonly { expandedAt?: number | null }[];
    const n = hand ? picks : orchard.states.length > 1 ? run.filter((x) => x.expandedAt !== null).length : 0;
    const path = orchard.rest ? orchard.states[orchard.rest].depth : null;
    return (
      <GlassDisplay
        position={[2.95, 1.62, 0.6]}
        rotation={[-0.16, -0.1, 0]}
        width={2.35}
        height={1.3}
        lines={hand ? text('展开了', `${n} / ${need}`, '个局面', '#ffc766') : text('展开了', n, path === null ? '还没找到' : `${path} 步到终点`, n > RUN_BUDGET || (n > 0 && path === null) ? '#ff8f77' : '#ffc766')}
      />
    );
  }
  const course = b.round === 0 && !closing;
  const blind = course || b.runs.some((r) => r.heuristic === 'none') ? canopy(course ? 'course' : 'hard').run : null;
  const last = lastGuided(b);
  const guided = course ? (estimateReady(b) ? guidedCourse() : null) : last ? runConfig(last) : null;
  return (
    <group>
      <GlassDisplay position={[-6.75, 1.62, 0.6]} rotation={[-0.16, 0.16, 0]} width={2.35} height={1.3} lines={blind ? text('不看估计', blind.order.length, steps(blind.path), '#9cc7ea') : text('不看估计', '?', '还没跑过', '#9cc7ea')} />
      <GlassDisplay
        position={[2.95, 1.62, 0.6]}
        rotation={[-0.16, -0.1, 0]}
        width={2.35}
        height={1.3}
        lines={guided ? text('看着估计走', guided.order.length, steps(guided.path), guided.path.length - 1 > canopy(course ? 'course' : 'hard').run.path.length - 1 || guided.order.length > 847 ? '#ff8f77' : '#ffc766') : text('看着估计走', '?', course ? '先把分打对' : '还没跑过', '#ffc766')}
      />
    </group>
  );
}

/** Act three: the same wheel, but the branches thicken with every sampled game. */
function Sampling(props: LevelViewProps<any, any> & Mine & { c: I03State }) {
  const { c, dispatch, chapter, grade, buckets } = props;
  const live = isLive(props);
  const send = (chapter.closing ? IDLE : dispatch) as (x: I03Action) => void;
  const { t, byHand } = useMemo(() => {
    if (!chapter.closing) return sampledTree(c);
    return { t: mctsRun(c.runs[c.runs.length - 1] ?? 300), byHand: false };
  }, [c, chapter.closing]);
  const done = manualIterations(t);
  const ended = !byHand || done >= MANUAL_ITERATIONS;
  const active = useMemo(() => new Set(byHand && !ended && t.phase !== 'select' ? t.path : []), [t, byHand, ended]);
  const seed = byHand ? 'by-hand' : `sampled-${t.iteration}-${c.runs.length}`;
  const plaques = byHand && t.nodes.length <= PLAQUES;
  const growth = useMemo(() => sampledGrowth(t, seed, { active, plaques }), [t, seed, active, plaques]);
  const [seen, setSeen] = useState<{ seed: string; phase: string; id: number } | null>(null);
  const stage = `${c.log.length}`;
  const rest = byHand ? t.cursor : 0;
  const at = seen && seen.seed === seed && seen.phase === stage && seen.id < t.nodes.length ? seen.id : rest;

  // the random game of the current round is really played out on the board
  const games = useMemo(() => {
    const from = t.nodes[at].board;
    if (at !== rest || !byHand || !t.rollout) return [from];
    const out = [from];
    for (const m of t.rollout.moves) out.push(play(out[out.length - 1], m));
    return out;
  }, [t, at, rest, byHand]);
  const board = useWalk(games, `${seed}:${stage}:${at}`, 0.25, 0.42);
  const best = recommendedMove(t);
  const goal = t.phase === 'select' ? bestUcbChild(t) : null;
  const parent = t.nodes[t.cursor];
  const picking = byHand && !ended && t.phase === 'select';

  const pick = (id: number) => {
    if (picking && live && parent.children.includes(id)) send({ type: 'select', child: id });
    else setSeen({ seed, phase: stage, id });
  };
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const keys = useMemo(() => t.nodes.map((n) => n.board.reduce<number>((s, v) => s * 3 + v, 0)), [t]);
  const outcome = result(board);
  const good = best !== null && bestMoves(I03_POSITION).includes(best);
  return (
    <group>
      <group position={[...HUB]}>
        <Wheel radii={plaques ? HAND_ARCS : SAMPLED_ARCS} />
        <Tree twigs={growth.twigs} seed={growth.seed} pace={growth.pace} z={0.06} onPick={pick} reach={plaques ? 0.4 : 0.2}>
          {(pose) =>
            t.nodes.map((n, i) => {
              const first = growth.nodes[i].depth === 1;
              if (!first && !plaques) return null;
              const kid = picking && parent.children.includes(i);
              const wins = Math.round(n.wins * 10) / 10;
              return (
                <Plaque
                  key={i}
                  pose={pose}
                  id={i}
                  size={growth.twigs[i].size}
                  tone={i === at || active.has(i) ? 'path' : c.lastMiss === i ? 'wrong' : !byHand && n.move === best ? 'path' : first ? 'open' : 'done'}
                  game={n.board}
                  mark={n.move}
                  tag={kid ? ucb1(parent.visits, n).toFixed(2) : first ? `${wins}/${n.visits}` : undefined}
                  tagTone={kid && c.lastMiss !== null && i === goal ? '#ffd98a' : undefined}
                />
              );
            })
          }
        </Tree>
        <Cursor growth={growth} id={at} over={null} />
      </group>
      <Shelf keys={keys} buckets={buckets} hot={null} />
      {SCORE_BOARDS.map((start, i) => (
        <Stand key={i} spot={{ at: [TRAY_X[0] - 0.1, 0.1 + i * 0.42, TRAY_Z + 0.1], lean: -Math.PI / 2 }}>
          <PuzzleTray board={start} live={false} />
        </Stand>
      ))}
      <Stand spot={{ at: [TRAY_X[1], 0, TRAY_Z], lean: LEAN }}>
        <GameTray
          board={board}
          live={live && at === 0 && !chapter.closing}
          onCell={(cell) => {
            const child = t.nodes[0].children.find((k) => t.nodes[k].move === cell);
            if (child !== undefined) pick(child);
          }}
        />
        {byHand && t.rollout && at === rest && outcome ? <Plate position={[0, -1.86, 0.3]} text={outcome === 'draw' ? '这一局下平了' : outcome === 1 ? '这一局 X 赢' : '这一局 O 赢'} /> : null}
      </Stand>
      <GlassDisplay
        position={[2.95, 1.62, 0.6]}
        rotation={[-0.16, -0.1, 0]}
        width={2.35}
        height={1.3}
        lines={[
          { text: `下了 ${t.nodes[0].visits} 局`, size: 0.32, color: '#cdb98c' },
          { text: byHand ? (ended ? '三轮跑完' : PHASE_ZH[t.phase]) : best === null ? '—' : CELL_NAMES[best], size: 0.52, color: byHand || good ? '#ffc766' : '#ff8f77' },
          { text: byHand ? `第 ${Math.min(done + 1, MANUAL_ITERATIONS)} 轮` : good ? '堵住了 X' : '堵不住 X', size: 0.32, color: '#cdb98c' },
        ]}
      />
      {!chapter.closing ? (
        <>
          <CardBoard position={[6.0, 3.05, -0.4]} rotation={[-0.1, -0.1, 0]} live={live} value={c.round} onPick={(i) => send({ type: 'selectRound', index: i })} cards={I03_ROUNDS.map((label, i) => ({ label: ['亲手跑四步', '下多少局才准'][i] ?? label, state: failed === i ? 'fail' : [manualIterations(sampledTree({ ...c, round: 0 }).t) >= MANUAL_ITERATIONS, c.runs.length > 0][i] ? 'done' : 'todo' }))} />
          <Console position={[CONSOLE[0], 0, CONSOLE[2]]} width={4.1} depth={c.round === 0 ? 2.4 : 3.3} lean={c.round === 0 ? undefined : 0.6}>
            {c.round === 0 ? (
              <>
                <KeyRow
                  position={[-1.95, 0.03, -0.3]}
                  height={0.32}
                  value={null}
                  disabled={!live || ended || t.phase === 'select'}
                  onPick={(v) => v === t.phase && send({ type: v } as I03Action)}
                  options={(['expand', 'simulate', 'backprop'] as const).map((p) => ({ value: p, label: PHASE_ZH[p] }))}
                />
                <Engraving text={ended ? '三轮都跑完了' : t.phase === 'select' ? '点数字最大的那枝' : `现在按「${PHASE_ZH[t.phase]}」`} height={0.3} color="#f2dcaa" align="left" position={[-1.95, 0.03, 0.45]} rotation={[-Math.PI / 2, 0, 0]} />
              </>
            ) : (
              <>
                <GuessRow position={[-1.85, 0.03, -0.68]} question={`先猜：下 ${DOUBTED} 局够不够`} options={I03_GUESSES} value={c.guess} right={seenEnough(c)} disabled={!live} onPick={(guess) => send({ type: 'setGuess', guess })} />
                <Engraving text="抽样下多少局" height={0.32} color="#f2dcaa" align="left" position={[-1.85, 0.03, 0.3]} rotation={[-Math.PI / 2, 0, 0]} />
                <KeyRow position={[-1.88, 0.03, 1.0]} height={0.32} gap={0.05} value={null} disabled={!live} onPick={(iterations) => send({ type: 'runIterations', iterations })} options={ITERATION_OPTIONS.map((n) => ({ value: n, label: String(n) }))} />
              </>
            )}
          </Console>
        </>
      ) : null}
    </group>
  );
}

interface Spot {
  readonly at: V3;
  readonly lean: number;
}

/** A tray on the table. It is carried, not teleported, when its place changes. */
function Stand({ spot, children }: { spot: Spot; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(spot.at[0], 60, 15);
  const y = useSpring(spot.at[1], 60, 15);
  const z = useSpring(spot.at[2], 60, 15);
  const lean = useSpring(spot.lean, 70, 15);
  useFrame(() => {
    const g = ref.current!;
    const r = -lean.current;
    // the lower edge stays on the table while the tray tips
    g.position.set(x.current, y.current + 0.2 + 1.48 * Math.cos(r), z.current);
    g.rotation.x = lean.current;
  });
  return (
    <group>
      <group ref={ref}>
        {children}
      </group>
    </group>
  );
}

/** The ring round the node that is on the real board, and a lighter one under the pointer. */
function Cursor({ growth, id, over }: { growth: Growth; id: number; over: number | null }) {
  const rings = [
    { node: id, color: '#ffd77a', wide: 1.5 },
    { node: over ?? -1, color: '#ffffff', wide: 1.35 },
  ];
  return (
    <>
      {rings.map(({ node, color, wide }, k) => {
        const t = growth.twigs[node];
        return t ? <Ring key={k} angle={t.angle} radius={t.radius} size={Math.max(0.12, t.size * wide)} color={color} square={growth.tones !== undefined} /> : null;
      })}
    </>
  );
}

function Ring({ angle, radius, size, color, square }: { angle: number; radius: number; size: number; color: string; square: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const a = useSpring(angle, 200, 24);
  const r = useSpring(radius, 200, 24);
  useFrame(() => {
    const [x, y] = [-Math.cos(Math.PI * (0.05 + 0.9 * a.current)) * r.current, Math.sin(Math.PI * (0.05 + 0.9 * a.current)) * r.current];
    ref.current!.position.set(x, y, 0.4);
  });
  return (
    <mesh ref={ref} scale={size} raycast={() => null} rotation={[0, 0, square ? Math.PI / 4 : 0]}>
      <ringGeometry args={square ? [0.52, 0.56, 4] : [0.5, 0.62, 28]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

function Shelf({ keys, buckets, hot }: { keys: readonly number[]; buckets: number; hot: number | null }) {
  return (
    <group position={[HUB[0], 1.24, 0.3]}>
      <Buckets keys={keys} count={buckets} width={6.6} hot={hot} />
      <Block mat="walnut" size={[7.1, 0.12, 0.95]} position={[0, -0.06, -0.02]} bevel={0.03} />
      <Block mat="walnut" tint="#7d5f46" size={[7.0, 1.1, 0.5]} position={[0, -0.66, -0.2]} bevel={0.03} />
    </group>
  );
}

/** The long chart table, the plinth of the wheel and the room behind them. */
function Room() {
  return (
    <group>
      <Shell x0={-26} x1={26} windows={[-13.2, 8.6, 14.4]} />
      <Block mat="walnut" tint="#a98362" size={[24, 0.4, 11.6]} position={[1.4, -0.2, 2.0]} bevel={0.08} />
      <Block mat="brass" size={[24.05, 0.07, 0.1]} position={[1.4, -0.09, 7.82]} cast={false} />
      <Block mat="felt" tint="#2f4a4a" size={[16.4, 0.03, 4.9]} position={[0.9, 0.012, 4.7]} bevel={0.01} cast={false} />
      <Block mat="granite" tint="#a3a7ad" size={[12.4, 1.84, 1.5]} position={[HUB[0], 0.92, HUB[2] - 0.2]} bevel={0.06} />
      <Block mat="brass" size={[12.5, 0.07, 1.56]} position={[HUB[0], 1.84, HUB[2] - 0.2]} bevel={0.02} />
      <Block mat="walnut" tint="#6f5540" size={[0.3, 5.4, 0.3]} position={[6.1, 2.6, -1.5]} bevel={0.05} />
    </group>
  );
}
