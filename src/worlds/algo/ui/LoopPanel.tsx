import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { loopSource } from '../engine/loops.ts';
import { LOOP_CASES, LOOP_QUESTIONS, liveProgram, liveTrace, loopUnlocked, type LoopAction, type LoopState } from '../levels/loopRuntime.ts';
import { useAsk } from './ask.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

export function LoopPanel({ state, dispatch, autoPlaying }: LevelViewProps<LoopState, LoopAction>) {
  const p = liveProgram(state);
  const trace = liveTrace(state);
  const unlocked = loopUnlocked(state);
  const { open } = useAsk(LOOP_QUESTIONS, state.quiz);
  const ev = state.cursor > 0 ? trace.events[state.cursor - 1] : null;
  const choose = (index: number) => {
    if (autoPlaying) return;
    open(LOOP_CASES[index].id);
    dispatch({ type: 'case', index });
  };
  const runaway = !trace.result.halted && state.cursor >= trace.events.length;
  return (
    <ChipPanel className="ad" aria-label="循环：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <Segmented aria-label="选择循环" value={state.caseIndex} onChange={choose} options={LOOP_CASES.map((x, k) => ({ value: k, label: `第 ${k + 1} 段`, testId: `loop-case-${k}` }))} />
        <code className="ad__code" data-testid="loop-source">
          {loopSource(p).join(' ')}
        </code>
        {unlocked ? (
          <>
            {(['limit', 'step'] as const).map((k) => (
              <label key={k} className="ad__field">
                {k === 'limit' ? '终点' : '步长'}
                <input className="aq__input mono" type="number" min={0} max={9} value={p[k]} disabled={autoPlaying} data-testid={`loop-${k}`} onChange={(e) => dispatch({ type: 'own', [k]: Number(e.target.value) })} />
              </label>
            ))}
          </>
        ) : null}
        <Replay
          cursor={unlocked ? state.cursor : 0}
          length={trace.events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={runaway ? `转了 ${trace.result.bodyRuns} 圈还没停：这是死循环。` : ev ? ev.note : '推一下小车，走一步。'}
          disabled={autoPlaying}
          locked={unlocked ? undefined : '先猜循环体执行几次。盖章后才能开车、改终点和步长。'}
          intervalMs={520}
          testId="loop-replay"
        />
      </div>
      <QuizBar questions={LOOP_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} onOpen={(id) => choose(LOOP_CASES.findIndex((c) => c.id === id))} />
    </ChipPanel>
  );
}
