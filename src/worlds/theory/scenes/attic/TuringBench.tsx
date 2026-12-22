import { useCallback, useMemo } from 'react';
import { ADD_ONE_MACHINE, readAt, rightStar, tapeToString } from '../../engine/turing.ts';
import { DESIGN_PUBLIC, GUESS_CELLS, GUESS_FROM, T01_ALPHABET, TRACE_TAPES, activeRun, checkDesign, confirmed, explainFumble, type T01Action, type T01State } from '../../levels/T01.runtime.ts';
import { MAX_STATES, ruleAt, symbolName, type TmTableAction } from '../../levels/tmTable.ts';
import { Plate, Press } from '../kit.tsx';
import { CardStand, CaseRack, GuessTiles, Riser } from './Desk.tsx';
import { NamePlate, RuleRack } from './RuleRack.tsx';
import { TapeMachine } from './TapeMachine.tsx';

const BOOK_STATES = ['START', 'ADD', 'CARRY', 'OVERFLOW', 'RETURN'] as const;
/** Names for new rows, in the order they are offered. */
const ROW_NAMES = ['FLIP', 'BACK', 'SCAN', 'TURN', 'WAIT', 'MARK', 'HOME'] as const;
const RACK = { x: -4.3, y: 1.95, z: -2.5, scale: 0.98 } as const;

/** Act one: the tape machine, its rack of rule cards, and a place to predict or to write cards. */
export function TuringBench({ state, dispatch, live, glory }: { state: T01State; dispatch: (a: T01Action) => void; live: boolean; glory: boolean }) {
  const { run, viewer, machine } = activeRun(state);
  const trace = state.tab === 'trace';
  const last = run.frames.length - 1;
  const step = Math.min(viewer.step, last);
  const frame = run.frames[step];
  const from = step > 0 ? run.frames[step - 1] : null;
  const stop = step === last ? run.stop : null;
  const tape = trace ? TRACE_TAPES[viewer.caseIndex] : DESIGN_PUBLIC[viewer.caseIndex];
  const sees = symbolName(readAt(frame.tape, frame.head));

  const traceCases = useMemo(() => TRACE_TAPES.map((t, i) => ({ text: t, state: confirmed(state, i) ? ('done' as const) : ('todo' as const) })), [state]);
  const designCases = useMemo(() => DESIGN_PUBLIC.map((t) => ({ text: t, state: checkDesign(state.table, t).passed ? ('done' as const) : ('todo' as const) })), [state.table]);
  const truth = useMemo(() => {
    if (!trace || step !== last) return null;
    return Array.from({ length: GUESS_CELLS }, (_, i) => readAt(run.final.tape, GUESS_FROM + i));
  }, [trace, step, last, run]);

  const sel = state.table.selected;
  const selRule = sel ? ruleAt(state.table, sel.state, sel.read) : undefined;
  const set = (patch: Partial<{ write: string; move: 'L' | 'R' | 'N'; next: string }>) => {
    if (!sel) return;
    const base = selRule ?? { write: sel.read, move: 'R' as const, next: sel.state };
    dispatch({ type: 'setRule', state: sel.state, read: sel.read, write: base.write, move: base.move, next: base.next, ...patch } as TmTableAction);
  };
  const newRow = ROW_NAMES.find((n) => !state.table.states.includes(n));

  const fumble = explainFumble(state);
  const line = fumble
    ? { text: fumble, tone: 'bad' as const }
    : stop === 'halt'
      ? trace
        ? { text: `停机。纸带上写着 ${tapeToString(run.final.tape)}`, tone: 'good' as const }
        : { text: checkDesign(state.table, tape).passed ? '停机。每一位都翻过来了，读写头也回到了右端' : checkDesign(state.table, tape).detail ?? '', tone: checkDesign(state.table, tape).passed ? ('good' as const) : ('bad' as const) }
      : stop === 'stuck'
        ? { text: `卡住了：${frame.state} 读到${sees}，架子上没有这张牌`, tone: 'bad' as const }
        : stop === 'limit'
          ? { text: `走了 ${run.steps} 步还没停，它在来回打转`, tone: 'bad' as const }
          : trace
            ? { text: `机器在 ${frame.state}，读到${sees}。该用哪张牌？`, tone: 'plain' as const }
            : { text: step === 0 && state.table.rules.length === 0 ? '把每一位翻过来，再回到右端的 *。规则由你写' : `机器在 ${frame.state}，读到${sees}`, tone: 'plain' as const };

  const onStep = useCallback(() => dispatch({ type: 'step' }), [dispatch]);
  const onBack = useCallback(() => dispatch({ type: 'back' }), [dispatch]);

  return (
    <group>
      <TapeMachine key={state.tab + viewer.caseIndex} frames={run.frames} step={step} stop={stop} live={live} middle={trace ? 1 : Math.floor(rightStar(tape) / 2)} glory={glory} onStep={onStep} onBack={onBack} />
      <RuleRack
        position={[RACK.x, RACK.y, RACK.z]}
        scale={RACK.scale}
        states={trace ? BOOK_STATES : state.table.states}
        alphabet={T01_ALPHABET}
        rules={trace ? ADD_ONE_MACHINE.rules : machine.rules}
        current={frame.state}
        fired={from?.rule ?? null}
        count={state.tick}
        wrong={state.fumble}
        selected={trace ? null : sel}
        live={live}
        line={line}
        onCard={(rule, s, read) => dispatch(trace ? { type: 'fire', rule } : { type: 'select', state: s, read })}
        onSlot={trace ? undefined : (s, read) => dispatch({ type: 'select', state: s, read })}
        onRemove={trace ? undefined : (name) => dispatch({ type: 'removeState', name })}
      />
      <NamePlate position={[2.4, 5.55, -3.2]} text="教材的加一机" on={trace} disabled={!live} onPress={() => dispatch({ type: 'tab', tab: 'trace' })} />
      <NamePlate position={[2.4, 4.75, -3.1]} text="你的取反机" on={!trace} disabled={!live} onPress={() => dispatch({ type: 'tab', tab: 'design' })} />
      {!trace && newRow && state.table.states.length < MAX_STATES ? (
        <group position={[2.4, 3.75, -3]}>
          <Press onPress={() => dispatch({ type: 'addState', name: newRow })} disabled={!live} sound="relay">
            {(hot) => <Plate text={`添一行 ${newRow}`} width={2.4} height={0.5} size={0.38} tint={hot ? '#3a2408' : undefined} />}
          </Press>
        </group>
      ) : null}
      <CaseRack position={[-4.1, 0.02, -1.5]} title={trace ? '两条纸带' : '试跑纸带'} cases={trace ? traceCases : designCases} value={viewer.caseIndex} live={live} onPick={(index) => dispatch({ type: 'case', index })} />
      <Riser up={trace}>
        <GuessTiles cells={state.guess[state.trace.caseIndex]} truth={state.predictions[state.trace.caseIndex] === '' ? null : truth} filled={state.predictions[state.trace.caseIndex] !== ''} x0={GUESS_FROM - 1} live={live && trace} onTurn={(cell) => dispatch({ type: 'guess', cell })} />
      </Riser>
      <Riser up={!trace}>
        <CardStand selected={sel} rule={selRule} alphabet={T01_ALPHABET} states={state.table.states} live={live && !trace} onSet={set} onClear={() => sel && dispatch({ type: 'clearRule', state: sel.state, read: sel.read })} x={-0.55} />
      </Riser>
    </group>
  );
}
