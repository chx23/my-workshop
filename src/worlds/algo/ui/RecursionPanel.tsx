import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { QUESTION_OF, REC_PROGRAMS, REC_QUESTIONS, currentEvent, programOf, replayUnlocked, traceOf, type RecAction, type RecProgramId, type RecState } from '../levels/recursionRuntime.ts';
import { QuizList } from './QuizList.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

/** A04 dock: pick a program, read its pseudocode, predict, then step through the frames. */
export function RecursionPanel({ state, dispatch, autoPlaying }: LevelViewProps<RecState, RecAction>) {
  const program = programOf(state.program);
  const proc = program.procs[program.entry];
  const trace = traceOf(state.program);
  const ev = currentEvent(state);
  const line = ev && 'line' in ev ? (ev.kind === 'call' ? 0 : ev.line) : -1;
  const unlocked = replayUnlocked(state);
  const printed = trace.events.slice(0, state.cursor).filter((e) => e.kind === 'print');
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel
        className="ad__main"
        title={
          <Segmented
            aria-label="选择程序"
            value={state.program}
            onChange={(id) => !autoPlaying && dispatch({ type: 'program', id: id as RecProgramId })}
            options={REC_PROGRAMS.map((p) => ({ value: p.id, label: `${p.title}(${p.arg})`, testId: `rec-program-${p.id}` }))}
          />
        }
      >
        <div className="ad__col">
          <pre className="acode" data-testid="rec-source">
            {proc.source.map((s, k) => (
              <span key={k} className="acode__line" data-on={k === line ? 'true' : undefined}>
                {s}
              </span>
            ))}
          </pre>
          <Replay
            cursor={unlocked ? state.cursor : 0}
            length={trace.events.length}
            onSet={(c) => dispatch({ type: 'cursor', cursor: c })}
            caption={ev ? ev.note : `${program.title}(${program.arg})：点「播放」一步步看调用栈怎样长高、缩回`}
            disabled={autoPlaying}
            locked={unlocked ? undefined : `先在右边预测 ${program.title}(${program.arg}) 的结果并确认，才能运行它`}
            intervalMs={600}
            testId="rec-replay"
          />
          <div className="atape" role="group" aria-label="输出" data-testid="rec-output">
            <span className="faint">输出</span>
            {printed.map((p, k) => (p.kind === 'print' ? <span key={k} className="atape__cell" data-tone="cyan">{p.value}</span> : null))}
            {QUESTION_OF[state.program] ? null : <span className="faint">（这个程序没有预测题，随便看）</span>}
          </div>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再运行">
        <QuizList
          questions={REC_QUESTIONS}
          quiz={state.quiz}
          dispatch={dispatch}
          disabled={autoPlaying}
          active={QUESTION_OF[state.program]}
          onFocus={(id) => !autoPlaying && dispatch({ type: 'program', id: id as RecProgramId })}
        />
      </ChipPanel>
    </div>
  );
}
