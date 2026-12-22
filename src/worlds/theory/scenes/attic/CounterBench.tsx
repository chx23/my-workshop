import { useMemo } from 'react';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Crank } from '../../../../platform/three/kit/handling.tsx';
import { linesOf } from '../../levels/bbEdit.ts';
import { PLATES_MAX, T02_TASKS, checkCase, lastStep, parseCached, viewRun, type T02Action, type T02State } from '../../levels/T02.runtime.ts';
import { Plate, useNotches } from '../kit.tsx';
import { CaseRack } from './Desk.tsx';
import { FourKeys, ProgramRack } from './ProgramRack.tsx';
import { NamePlate } from './RuleRack.tsx';
import { SideBySide, Trolley, Tube } from './Counters.tsx';

const TUBE_X0 = -1.6;
const TUBE_GAP = 1.34;
const TUBES = 5;

/** What the plate at the pointer is about to do, in words. */
function saying(kind: string, name: string, value: bigint): string {
  if (kind === 'incr') return `${name} 里放进一颗`;
  if (kind === 'decr') return value > 0n ? `从 ${name} 里取走一颗` : `${name} 已经空了，减一还是 0`;
  if (kind === 'clear') return `把 ${name} 全部倒掉`;
  if (kind === 'while') return value > 0n ? `${name} 还有 ${value} 颗，没空，进圈里去` : `${name} 空了，跳出这一圈`;
  return '到了圈底，绕回去再看一眼';
}

/** Act two: a machine with four kinds of plate and a few tubes of balls. */
export function CounterBench({ state, dispatch, live }: { state: T02State; dispatch: (a: T02Action) => void; live: boolean }) {
  const task = T02_TASKS[state.task];
  const source = state.sources[state.task];
  const parsed = parseCached(source);
  const run = viewRun(state);
  const last = lastStep(state);
  const step = Math.min(state.step, last);
  const frame = run?.frames?.[step] ?? null;
  const lines = useMemo(() => (parsed.ok ? linesOf(parsed.program.ops) : []), [parsed]);
  const init = task.publicCases[state.caseIndex].init;
  const vars = frame?.vars ?? Object.fromEntries(Object.entries(init).map(([k, v]) => [k, BigInt(v)]));
  const names = useMemo(() => {
    const rank = (k: string) => (task.shown.includes(k) ? task.shown.indexOf(k) : 10);
    return Object.keys(vars).sort((a, b) => rank(a) - rank(b)).slice(0, TUBES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task, Object.keys(vars).join()]);
  const op = frame && lines[frame.pc] ? lines[frame.pc] : null;
  const over = Boolean(run && lines.length > 0 && step === last);
  const halted = over && run!.status === 'halted';
  const cases = useMemo(
    () => task.publicCases.map((c) => ({ text: Object.entries(c.init).map(([k, v]) => `${k}=${v}`).join(' '), state: checkCase(task, source, c).passed ? ('done' as const) : ('todo' as const) })),
    [task, source]
  );
  const tasks = useMemo(() => T02_TASKS.map((t, i) => t.publicCases.every((c) => checkCase(t, state.sources[i], c).passed)), [state.sources]);
  const check = over ? checkCase(task, source, task.publicCases[state.caseIndex]) : null;
  const x = (name: string) => TUBE_X0 + Math.max(0, names.indexOf(name)) * TUBE_GAP;
  const { angle, turn, release } = useNotches(
    () => dispatch({ type: 'step' }),
    () => dispatch({ type: 'back' })
  );

  const line = !parsed.ok
    ? { text: `第 ${parsed.errors[0].line} 行：${parsed.errors[0].message}`, color: '#ff9a7c' }
    : over && !halted
      ? { text: `走了 ${run!.steps} 步还没停。圈里有没有让它变空的牌？`, color: '#ff9a7c' }
      : halted
        ? { text: check!.passed ? `停了。${task.id === 'copy' ? 'Y 和 X 一样多，X 也没少' : `Z 正好是 X 乘 Y`}` : `停了，但是${check!.detail}`, color: check!.passed ? '#8df0b4' : '#ff9a7c' }
        : op && step > 0
          ? { text: saying(op.kind, op.name, vars[op.name] ?? 0n), color: '#ffd48a' }
          : { text: task.goal.replace(/（.*）/, ''), color: '#ffd48a' };

  return (
    <group>
      <ProgramRack
        position={[-6.0, 0.28, -2.0]}
        lines={lines}
        pc={frame ? frame.pc : null}
        cursor={Math.min(state.cursor, lines.length - 1)}
        live={live}
        error={parsed.ok ? null : '文字版里有一行写错了'}
        onSelect={(at) => dispatch({ type: 'cursor', at })}
        onRename={(at) => dispatch({ type: 'rename', at })}
      />
      <FourKeys
        position={[-3.0, 0.2, 3.1]}
        letter={state.letter}
        live={live && parsed.ok}
        canRemove={state.cursor >= 0 && lines.length > 0}
        onLetter={(name) => dispatch({ type: 'letter', name })}
        onKey={(kind) => lines.length < PLATES_MAX && dispatch({ type: 'insert', kind })}
        onRemove={() => dispatch({ type: 'remove' })}
      />
      <group position={[0, 0, -1.4]}>
        <Trolley x={x(op && op.kind !== 'end' ? op.name : names[0])} x0={TUBE_X0 - 0.85} x1={TUBE_X0 + TUBE_GAP * (TUBES - 1) + 0.95} busy={Boolean(op && step > 0)} />
        {names.map((name) => (
          <Tube
            key={name}
            x={x(name)}
            name={name}
            value={vars[name] ?? 0n}
            working={op?.kind !== 'end' && op?.name === name}
            bet={state.bets[name] ?? null}
            settled={halted}
            live={live}
            onBet={task.shown.includes(name) ? (value) => dispatch({ type: 'bet', name, value }) : null}
          />
        ))}
      </group>
      <group position={[1.3, 6.2, -1.9]}>
        <Block mat="blackSteel" size={[8.2, 0.7, 0.2]} position={[0, 0, -0.1]} bevel={0.06} />
        {[-1, 1].map((s) => (
          <Block key={s} mat="brass" size={[8.24, 0.05, 0.24]} position={[0, s * 0.35, -0.08]} cast={false} />
        ))}
        <Engraving key={line.text} glow text={line.text} height={0.42} color={line.color} position={[0, 0, 0.012]} />
      </group>
      <NamePlate position={[-7.3, 6.25, -2.5]} text="一 复制" on={state.task === 0} done={tasks[0]} disabled={!live} onPress={() => dispatch({ type: 'task', index: 0 })} />
      <NamePlate position={[-4.75, 6.25, -2.5]} text="二 乘法" on={state.task === 1} done={tasks[1]} disabled={!live} onPress={() => dispatch({ type: 'task', index: 1 })} />
      <CaseRack position={[state.task === 1 ? 4.5 : 4.0, 0.02, 2.35]} title="装几颗" width={state.task === 1 ? 2.95 : 2.5} size={state.task === 1 ? 0.4 : 0.48} cases={cases} value={state.caseIndex} live={live} onPick={(index) => dispatch({ type: 'case', index })} />
      <SideBySide position={[7.35, 0, -2.6]} rotation={[0, -0.24, 0]} live={live} />
      <Crank position={[7.1, 0.02, 3.4]} radius={0.78} angle={angle} disabled={!live || !parsed.ok || lines.length === 0} onTurn={turn} onRelease={release}>
        <Plate text="转一格，走一块牌" position={[0, 0.14, 1.16]} rotation={[-0.85, 0, 0]} width={2.6} height={0.42} size={0.34} />
      </Crank>
    </group>
  );
}
