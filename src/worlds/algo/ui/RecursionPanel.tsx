import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { QUESTION_OF, REC_PROGRAMS, REC_QUESTIONS, currentEvent, liveProgramOf, liveTraceOf, replayUnlocked, type RecAction, type RecProgramId, type RecState } from '../levels/recursionRuntime.ts';
import { useAsk } from './ask.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

export function RecursionPanel({ state, dispatch, autoPlaying }: LevelViewProps<RecState, RecAction>) {
  const program = liveProgramOf(state);
  const trace = liveTraceOf(state);
  const ev = currentEvent(state);
  const unlocked = replayUnlocked(state);
  const { open } = useAsk(REC_QUESTIONS, state.quiz);
  const printed = trace.events.slice(0, state.cursor).flatMap((e) => (e.kind === 'print' ? [e.value] : []));
  const choose = (id: RecProgramId) => {
    if (autoPlaying) return;
    if (QUESTION_OF[id]) open(QUESTION_OF[id]);
    dispatch({ type: 'program', id });
  };
  return (
    <ChipPanel className="ad" aria-label="递归：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <Segmented aria-label="选择程序" value={state.wild ? '' : state.program} onChange={(id) => choose(id as RecProgramId)} options={REC_PROGRAMS.map((p) => ({ value: p.id, label: `${p.title}(${p.arg})`, testId: `rec-program-${p.id}` }))} />
        <Button size="sm" variant="quiet" aria-pressed={state.wild} disabled={autoPlaying || !replayUnlocked(state, 'test1')} data-testid="rec-wild" title="Test1 从 6 开始" onClick={() => dispatch({ type: 'wild', on: !state.wild })}>
          Test1(6)
        </Button>
        <details className="ad__more">
          <summary>伪代码</summary>
          <pre className="acode" data-testid="rec-source">
            {program.procs[program.entry].source.join('\n')}
          </pre>
        </details>
        <Replay
          cursor={unlocked ? state.cursor : 0}
          length={trace.events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={ev ? ev.note : '压上第一本账册，或点播放。'}
          disabled={autoPlaying}
          locked={unlocked ? undefined : '先猜结果，盖章后才能运行。'}
          intervalMs={600}
          testId="rec-replay"
        />
        <span className="mono" data-testid="rec-output">
          打印 {printed.slice(-8).join(' ') || '无'}
        </span>
      </div>
      <QuizBar questions={REC_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} onOpen={(id) => choose((Object.keys(QUESTION_OF) as RecProgramId[]).find((k) => QUESTION_OF[k] === id)!)} />
    </ChipPanel>
  );
}
