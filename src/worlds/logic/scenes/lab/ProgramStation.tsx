import { useEffect, useMemo, useState } from 'react';
import type { GradeResult } from '../../../../platform/contracts.ts';
import type { ComponentLibrary } from '../../engine/contracts.ts';
import { visibleChips } from '../../levels/chips.ts';
import { codeLines, insertCard, tearOut } from '../../levels/cards.ts';
import type { CircuitState } from '../../levels/circuitRuntime.ts';
import { ownCircuit, ownCpuFrom } from '../../levels/ownCpu.ts';
import { CASES, currentLine, machineCircuit, machineLibrary, machineSnapshot, ownSnapshot, type ProgramAction, type ProgramFocus, type ProgramState } from '../../levels/programRuntime.ts';
import { Board } from './Board.tsx';
import { planBoard } from './boardPlan.ts';
import { CardTray } from './CardTray.tsx';
import type { Casing } from './Chip.tsx';
import { CpuDeck } from './CpuDeck.tsx';
import { Desk, KeyCap } from './Desk.tsx';
import { Listing } from './Listing.tsx';
import { Readout } from './Readout.tsx';
import { RunPanel } from './RunPanel.tsx';
import { MAIN, MAT, TRAY_X, backOf, deskAt, frontOf, legible } from './layout.ts';
import { MAIN_BOARD } from './sockets.tsx';
import { cpuNote, programCard } from './words.ts';
import { useWave } from './useWave.ts';

const NO_WORDS: readonly number[] = [];
const NOTHING: readonly string[] = [];
const ink = (z: number) => legible(MAIN, MAIN.z + z);

/** The same main board, now with a program to run: cards to write it, a panel to run it, a lever to run it on one's own CPU. */
export function ProgramStation({ state, dispatch, live, grade, l13, l13Passed, closing, passed }: {
  state: ProgramState;
  dispatch: (a: ProgramAction) => void;
  live: boolean;
  grade: GradeResult | null;
  l13: CircuitState | undefined;
  l13Passed: boolean;
  closing: boolean;
  passed: boolean;
}) {
  const words = state.assembled.ok ? state.assembled.words : NO_WORDS;
  const cpu = state.own?.cpu;
  const circuit = useMemo(() => (cpu ? ownCircuit(cpu, words) : machineCircuit(words)), [cpu, words]);
  const library: ComponentLibrary = cpu?.library ?? machineLibrary();
  const plan = useMemo(() => planBoard(circuit, library, { width: MAIN.width, depth: MAIN.depth, ...MAIN_BOARD }), [circuit, library]);
  const snap = useMemo(() => (state.own ? ownSnapshot(state) : machineSnapshot(state)), [state]);
  const ports = snap?.ports ?? null;
  const { travel, wave, anew } = useWave(plan, circuit, library, ports, 0.42, passed ? 1 : 0);
  const memory = snap?.state.memories ? (Object.values(snap.state.memories)[0] ?? null) : null;
  const [front, back] = [frontOf(MAIN), backOf(MAIN)];
  const own = useMemo(() => new Map(visibleChips('L13').map((c) => [c.key, !c.given])), []);
  const casingOf = (key: string | undefined): Casing => (key && (own.get(key) || l13?.custom[key]) ? 'own' : 'given');

  const lines = useMemo(() => codeLines(state.source), [state.source]);
  const [cursor, setCursor] = useState(-1);
  const mark = Math.min(cursor, lines.length - 1);
  const row = currentLine(state);
  const at = row === null ? null : lines.findIndex((l) => l.row === row - 1);
  const error = state.assembled.ok ? null : state.assembled;
  const focus = grade && !grade.passed ? (grade.focus as ProgramFocus | undefined) : undefined;
  const missed = focus?.kind === 'program' ? focus.caseIndex : null;

  const mount = useMemo(() => ownCpuFrom(l13, l13Passed), [l13, l13Passed]);
  const test = CASES[state.caseIndex];

  /* Closing scene: the machine keeps itself busy. It rests on the finished output, then starts over. */
  const stop = state.machine?.stop ?? null;
  useEffect(() => {
    if (!closing || !state.assembled.ok) return undefined;
    if (state.playing) return undefined;
    // the player's own touch on the panel is respected: only a finished or untouched machine is started
    if (state.machine && !stop) return undefined;
    const id = window.setTimeout(() => dispatch({ type: 'play', on: true }), stop ? 2600 : 900);
    return () => window.clearTimeout(id);
  }, [closing, state.playing, state.machine, state.assembled.ok, stop, dispatch]);

  return (
    <group position={[0, MAT, 0]}>
      <group position={[0, 0, MAIN.z]}>
        <Board plan={plan} circuit={circuit} library={library} ports={ports} travel={travel} wave={wave} casingOf={casingOf} flat ink={ink} anew={anew} memory={memory} />
      </group>
      <Readout plan={plan} ports={ports} travel={travel} z={back} wrong={state.own?.run?.diff ? [state.own.run.diff.pin] : NOTHING} tags={false} aside />
      <Listing
        position={[5.05, 0, back - 0.75]}
        title={error ? `第 ${lines.findIndex((l) => l.row === error.line - 1)} 条写错了` : '程序'}
        lines={lines.map((l) => l.text)}
        at={at !== null && at >= 0 ? at : null}
        cursor={live ? mark : null}
        wrong={error ? lines.findIndex((l) => l.row === error.line - 1) : null}
        onPick={live ? setCursor : undefined}
      />
      <RunPanel
        z={front}
        width={MAIN.width}
        n={Number(test.memory[240])}
        playing={state.playing}
        outputs={state.own?.run ? state.own.run.outputs : (state.machine?.outputs ?? NO_WORDS)}
        expected={test.expectedOutput}
        tick={state.tick}
        disabled={!live}
        stuck={!state.assembled.ok}
        send={dispatch}
        nextCase={() => dispatch({ type: 'selectCase', index: missed !== null && missed !== state.caseIndex ? missed : (state.caseIndex + 1) % CASES.length })}
      />
      <group position={[0, 0, deskAt(MAIN).z]}>
        <Desk position={[TRAY_X, 0, 0]} away={closing} front="拿指令卡" question={programCard(state)} disabled={!live} onGuess={(choice) => dispatch({ type: 'guess', choice })} onReveal={() => dispatch({ type: 'reveal' })} onAgain={() => dispatch({ type: 'forgetGuess' })}>
          {(up) => (
            <CardTray
              disabled={!live || !up}
              onPlay={(card) => {
                const next = insertCard(state.source, mark, card);
                dispatch({ type: 'edit', source: next });
                setCursor(lines.length && codeLines(next).length > 1 ? mark + 1 : 0);
              }}
            />
          )}
        </Desk>
        {closing ? null : <KeyCap
          position={[-3.9, 0.02, 1.87]}
          width={2.5}
          height={0.46}
          text={mark >= 0 ? `撕掉第 ${mark} 条` : '先点一行程序'}
          disabled={!live || mark < 0}
          onPress={() => {
            dispatch({ type: 'edit', source: tearOut(state.source, mark) });
            setCursor(mark - 1);
          }}
        />}
        <CpuDeck position={[4.05, 0, 0]} own={state.own !== null} note={cpuNote(state, mount)} disabled={!live || !('cpu' in mount)} onThrow={(on) => 'cpu' in mount && dispatch({ type: 'mount', cpu: on ? mount.cpu : null })} />
      </group>
    </group>
  );
}
