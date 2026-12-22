import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { canStep, replay, type ExecState } from '../../engine/interleave.ts';
import { breadSystem, PC_CORRECT, pcSystem } from '../../engine/programs.ts';
import { focusRound } from '../../levels/common.ts';
import { activeBread, createO05State, O05_ROUNDS, planVerdict, ROUND_ORDER, runOf, WARM_UP, type O05Action, type O05State } from '../../levels/O05.runtime.ts';
import { BUFFER, createO06State, ITEMS, O06_ROUNDS, producerHeld, SYS0, verdictOf, type O06Action, type O06State } from '../../levels/O06.runtime.ts';
import { createO07State, cycleOf, N, O07_ROUNDS, strategyVerdict, systemOf, type O07Action, type O07State } from '../../levels/O07.runtime.ts';
import { breadErrand, lasts, rackErrand, tableErrand } from './errands.ts';
import { lockedRun, useHousehold } from './flatMath.ts';
import { Hall } from './Hall.tsx';
import { Kitchen } from './Kitchen.tsx';
import { CARDS_AT, HALL_CARDS_AT, TABLE_CARDS_AT } from './layout.ts';
import { Room } from './Room.tsx';
import { Table } from './Table.tsx';

const IDLE = () => undefined;
const LOCKED = breadSystem(5);
const QUEUE = pcSystem(PC_CORRECT(BUFFER, ITEMS));

/** One flat for three acts: a fridge raced for, a rack queued at, a table where everyone waits. */
export function FlatScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, closing, handingOver, carried } = chapter;
  const a = useMemo(() => (acts[0]?.state as O05State | undefined) ?? createO05State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as O06State | undefined) ?? createO06State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as O07State | undefined) ?? createO07State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const bread = index === 0 ? (dispatch as (x: O05Action) => void) : IDLE;
  const rack = index === 1 ? (dispatch as (x: O06Action) => void) : IDLE;
  const dine = index === 2 ? (dispatch as (x: O07Action) => void) : IDLE;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;

  const plan = useMemo(() => lockedRun(a), [a]);
  const kitchen = useHousehold(LOCKED, closing, (_, k) => plan[k] ?? null, (s: ExecState, p) => lasts(breadErrand(LOCKED, s, p)));
  // both sides get their turn, a few steps at a time
  const hall = useHousehold(QUEUE, closing, (s, k) => {
    const want = Math.floor(k / 5) % 2;
    return canStep(QUEUE, s, want) ? want : 1 - want;
  }, (s, p) => lasts(rackErrand(QUEUE, s, p)));
  const rule = systemOf(c.strategy && strategyVerdict(c.strategy).ok ? c.strategy : 'ordered');
  const table = useHousehold(rule, closing, (s, k) => Array.from({ length: N }, (_, i) => (k * 2 + i) % N).find((p) => canStep(rule, s, p)) ?? null, (s, p) => lasts(tableErrand(rule, s, p)));
  const warm = useMemo(() => activeBread({ ...a, round: WARM_UP }).run.final.vars.bread > 1, [a]);
  const solved = [runOf(a.schedule).final.vars.bread === 2, a.plan !== null && planVerdict(a.plan).ok, warm];
  const cards = ROUND_ORDER.map((r) => ({ label: O05_ROUNDS[r].label, state: index === 0 && failed === r ? ('fail' as const) : solved[r] ? ('done' as const) : ('todo' as const) }));

  const rackDone = [producerHeld(b.schedule), verdictOf(b.cfg).ok && b.checked !== null];
  const rackCards = O06_ROUNDS.map((r, i) => ({ label: r.label, state: index === 1 && failed === i ? ('fail' as const) : rackDone[i] ? ('done' as const) : ('todo' as const) }));
  // dinner on the table: everything the rack let through
  const boxes = verdictOf(b.cfg).ok ? ITEMS : replay(SYS0, b.schedule).final.vars.made;
  const loaves = runOf(a.schedule).final.vars.bread;
  const tableDone = [cycleOf('naive', c.schedule) !== null, c.strategy !== null && strategyVerdict(c.strategy).ok];
  const tableCards = O07_ROUNDS.map((r, i) => ({ label: r.label, state: index === 2 && failed === i ? ('fail' as const) : tableDone[i] ? ('done' as const) : ('todo' as const) }));

  return (
    <group>
      <Room />
      <Kitchen b={a} here={index === 0} live={live && (index === 0 || closing)} act={bread} rota={carriedAs(carried, 'timetable')} closing={closing} run={closing ? { ...kitchen, plan: 5 } : null} />
      <CardBoard position={CARDS_AT} rotation={[-0.42, 0.12, 0]} cards={cards} value={ROUND_ORDER.indexOf(a.round as 0 | 1 | 2)} live={live && index === 0} onPick={(i) => bread({ type: 'selectRound', index: ROUND_ORDER[i] })} />
      <Hall b={b} here={index === 1} live={live && (index === 1 || closing)} act={rack} run={closing ? hall : null} closing={closing} loaves={index === 0 ? 0 : loaves} />
      <Table c={c} here={index === 2} live={live && (index === 2 || closing)} act={dine} run={closing ? table : null} closing={closing} boxes={index === 2 ? boxes : 0} loaves={index === 2 ? loaves : 0} />
      {index === 1 ? <CardBoard position={HALL_CARDS_AT} rotation={[-0.42, 0.12, 0]} cards={rackCards} value={b.round} live={live && !closing} onPick={(i) => rack({ type: 'selectRound', index: i })} /> : null}
      {index === 2 ? <CardBoard position={TABLE_CARDS_AT} rotation={[-0.5, 0.12, 0]} cards={tableCards} value={c.round} live={live && !closing} onPick={(i) => dine({ type: 'selectRound', index: i })} /> : null}
    </group>
  );
}
